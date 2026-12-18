import tracer from 'dd-trace';

import { connectionService, isTemplatesZeroPath, localFileService, remoteFileService } from '@nangohq/shared';
import { Err, integrationFilesAreRemote, isCloud, Ok, stringifyError } from '@nangohq/utils';

import { SyncConflictError } from '../../runtime/adapter.js';
import { getRuntimeAdapter } from '../../runtime/runtimes.js';

import type { LogContext } from '@nangohq/logs';
import type { NangoProps, RoutingContext } from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { JsonValue } from 'type-fest';

export async function startScript({
    taskId,
    nangoProps,
    routingContext,
    arg,
    logCtx,
    code
}: {
    taskId: string;
    nangoProps: NangoProps;
    routingContext: RoutingContext;
    arg?: JsonValue | undefined;
    logCtx: LogContext;
    code?: string | undefined;
}): Promise<Result<void>> {
    return tracer.trace(
        'runScript',
        {
            tags: {
                accountId: nangoProps.team?.id,
                environmentId: nangoProps.environmentId,
                connectionId: nangoProps.connectionId,
                providerConfigKey: nangoProps.providerConfigKey,
                syncId: nangoProps.syncId,
                syncName: nangoProps.syncConfig.sync_name
            }
        },
        async (span) => {
            try {
                const script = code ?? (await getDeployedScript(nangoProps));

                if (!script) {
                    throw new Error(`Unable to find integration file`);
                }
                if (!nangoProps.team) {
                    throw new Error(`No team provided (instead ${nangoProps.team})`);
                }

                const runtimeAdapter = await tracer.trace('runScript.getRuntimeAdapter', async () => getRuntimeAdapter({ nangoProps, routingContext }));
                if (runtimeAdapter.isErr()) {
                    throw runtimeAdapter.error;
                }
                const res = await runtimeAdapter.value.invoke({
                    taskId,
                    nangoProps,
                    code: script,
                    codeParams: (arg as object) || {},
                    routingContext
                });

                if (res.isErr()) {
                    throw res.error;
                }

                await connectionService.trackExecution(nangoProps.nangoConnectionId);
                return Ok(undefined);
            } catch (err) {
                if (err instanceof SyncConflictError) {
                    span?.setTag('sync_conflict', true);
                    return Err(err);
                }
                span?.setTag('error', err);
                const errMessage = `Error starting function '${nangoProps.syncConfig.sync_name}': ${stringifyError(err, { pretty: true })}`;
                void logCtx.error(errMessage, { error: err });
                return Err(errMessage);
            }
        }
    );
}

async function getDeployedScript(nangoProps: NangoProps): Promise<string | null> {
    const fileLocation = nangoProps.syncConfig.file_location;
    return isCloud || integrationFilesAreRemote || isTemplatesZeroPath(fileLocation)
        ? await tracer.trace('runScript.getFile', async () => remoteFileService.getFile(fileLocation))
        : localFileService.getIntegrationFile({
              syncConfig: nangoProps.syncConfig,
              providerConfigKey: nangoProps.providerConfigKey,
              scriptType: nangoProps.scriptType
          });
}
