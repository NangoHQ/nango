import { logContextGetter } from '@nangohq/logs';
import { configService, deployTemplate, functionLookupService, syncManager } from '@nangohq/shared';

import { getOrchestrator } from '../utils/utils.js';
import flowService from './flow.service.js';

import type { DBEnvironment, DBTeam, ScriptTypeLiteral, SyncDeploymentResult } from '@nangohq/types';

const orchestrator = getOrchestrator();

export type DeployIntegrationTemplateReason =
    | 'legacy_actions_deprecated'
    | 'integration_not_found'
    | 'template_not_found'
    | 'ambiguous_template'
    | 'template_already_deployed'
    | 'template_files_unavailable'
    | 'non_runnable_type'
    | 'failed_to_deploy';

export type DeployIntegrationTemplateOutcome =
    | { ok: true; result: SyncDeploymentResult; type: 'action' | 'sync' }
    | { ok: false; reason: DeployIntegrationTemplateReason; cause?: Error };

/** Errors of `deployTemplate` with a reason of their own; any other is `failed_to_deploy`. */
const reasonByErrorType = new Map<string | undefined, DeployIntegrationTemplateReason>([
    ['template_already_deployed', 'template_already_deployed'],
    ['template_not_found', 'template_not_found'],
    ['template_files_unavailable', 'template_files_unavailable']
]);

/**
 * Deploys a catalog template onto an integration: resolves the template from the catalog (keyed by the
 * integration's own provider), deploys it, and triggers it for existing connections.
 */
export async function deployIntegrationTemplate({
    environment,
    account,
    providerConfigKey,
    name,
    type
}: {
    environment: DBEnvironment;
    account: DBTeam;
    providerConfigKey: string;
    name: string;
    type?: ScriptTypeLiteral | undefined;
}): Promise<DeployIntegrationTemplateOutcome> {
    const integration = await configService.getProviderConfig(providerConfigKey, environment.id);
    if (!integration) {
        return { ok: false, reason: 'integration_not_found' };
    }

    // When `type` is omitted, infer it from the catalog: a template name is almost always unique
    // across sync/action for a provider. Only flag ambiguity when the same name exists as both.
    const candidateTypes: ScriptTypeLiteral[] = type ? [type] : ['sync', 'action'];
    const matches = candidateTypes.flatMap((candidate) => {
        const found = flowService.getFlowByIntegrationAndName({ provider: integration.provider, type: candidate, scriptName: name });
        return found ? [{ type: candidate, template: found }] : [];
    });

    const [match, ...rest] = matches;
    if (!match) {
        return { ok: false, reason: 'template_not_found' };
    }
    if (rest.length > 0) {
        return { ok: false, reason: 'ambiguous_template' };
    }
    const { type: resolvedType, template } = match;
    if (resolvedType !== 'sync' && resolvedType !== 'action') {
        return { ok: false, reason: 'non_runnable_type', cause: new Error(`Template '${name}' resolved to non-runnable type '${resolvedType}'`) };
    }

    if (resolvedType === 'action') {
        const canDeployActions = await functionLookupService.hasActiveLegacyActions({ accountId: account.id });
        if (!canDeployActions) {
            return { ok: false, reason: 'legacy_actions_deprecated' };
        }
    }
    const logCtx = await logContextGetter.create({ operation: { type: 'deploy', action: 'prebuilt' } }, { account, environment });
    const resDeploy = await deployTemplate({
        environment,
        team: account,
        template,
        integration,
        deployInfo: { integrationId: providerConfigKey, provider: integration.provider },
        logCtx
    });
    if (resDeploy.isErr()) {
        // deployTemplate returns a NangoError whose `type` carries the failure code; read it structurally
        // rather than via `instanceof` (the class identity differs across the dist/src boundary in tests).
        const errType = (resDeploy.error as { type?: string }).type;
        const reason = reasonByErrorType.get(errType) ?? 'failed_to_deploy';
        return { ok: false, reason, cause: resDeploy.error };
    }

    const deploy = resDeploy.value;
    await syncManager.triggerIfConnectionsExist({ flows: [deploy.result], environmentId: environment.id, logContextGetter, orchestrator });

    return { ok: true, result: deploy.result, type: resolvedType };
}
