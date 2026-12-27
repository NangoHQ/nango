import { defaultOperationExpiration, logContextGetter, OtlpSpan } from '@nangohq/logs';
import { configService, connectionService, pubsub, resolveLegacyAction } from '@nangohq/shared';
import { Err, Ok, truncateJson } from '@nangohq/utils';

import { envs } from '../env.js';
import { getOrchestrator } from '../utils/utils.js';
import { expectsStructuredInput, hasUndeclaredInputField } from './actionInputSchema.js';

import type { LogContextOrigin } from '@nangohq/logs';
import type { CallerDebounce, DebouncedExecution, NangoError } from '@nangohq/shared';
import type { AsyncActionResponse, DBTeam, EnvironmentWithoutSecrets, FunctionSource, OperationActor, Result } from '@nangohq/types';
import type { Span } from 'dd-trace';

export type ActionExecutionSuccess = AsyncActionResponse | { data: unknown } | { debounced: DebouncedExecution };

export type ActionExecutionErrorCode =
    | 'unknown_connection'
    | 'unknown_provider'
    | 'unknown_action'
    | 'disabled_action'
    | 'invalid_input'
    | 'action_failed'
    | 'internal_error';

export class ActionExecutionError extends Error {
    readonly code: ActionExecutionErrorCode;
    /** Set when the orchestrator ran the action and it failed, so callers can report the underlying failure. */
    readonly nangoError: NangoError | undefined;

    constructor({ code, message, nangoError }: { code: ActionExecutionErrorCode; message: string; nangoError?: NangoError }) {
        super(message);
        this.name = 'ActionExecutionError';
        this.code = code;
        this.nangoError = nangoError;
    }
}

export interface ActionExecution {
    /** Created once the action is known to exist, so callers can enrich the operation afterwards. */
    logCtx: LogContextOrigin | undefined;
    functionSource?: FunctionSource | undefined;
    functionVersion?: string | undefined;
    result: Result<ActionExecutionSuccess, ActionExecutionError>;
}

/**
 * Executes an action and reports the outcome as a value.
 *
 * Transport agnostic on purpose: HTTP handlers, MCP tool calls and agent sessions all
 * map the outcome to their own response shape.
 */
export async function executeAction({
    account,
    environment,
    connectionId,
    providerConfigKey,
    actionName,
    input,
    mcpInput,
    isAsync,
    retryMax,
    span,
    actor,
    logMeta,
    debounce
}: {
    account: DBTeam;
    environment: EnvironmentWithoutSecrets;
    connectionId: string;
    providerConfigKey: string;
    actionName: string;
    input?: unknown;
    /** MCP callers receive guidance on stringified inputs and warnings for extra fields. */
    mcpInput?: boolean | undefined;
    isAsync: boolean;
    retryMax: number;
    span: Span;
    actor?: OperationActor | undefined;
    /** Added to the operation's meta, next to the input. */
    logMeta?: Record<string, unknown> | undefined;
    /** Only for synchronous actions without retries. Within the TTL, a call with the same key does not run the action and gets the outcome of the first call. */
    debounce?: CallerDebounce | undefined;
}): Promise<ActionExecution> {
    let logCtx: LogContextOrigin | undefined;
    let functionSource: FunctionSource | undefined;
    let functionVersion: string | undefined;
    try {
        const { success, response: connection } = await connectionService.getConnection(connectionId, providerConfigKey, environment.id);
        if (!success || !connection) {
            return { logCtx, result: Err(new ActionExecutionError({ code: 'unknown_connection', message: 'Failed to find connection' })) };
        }

        const provider = await configService.getProviderConfig(providerConfigKey, environment.id);
        if (!provider) {
            return { logCtx, result: Err(new ActionExecutionError({ code: 'unknown_provider', message: 'Failed to find provider' })) };
        }

        const resolved = await resolveLegacyAction({ accountUuid: account.uuid, environmentId: environment.id, integration: provider, name: actionName });
        if (resolved.kind === 'missing') {
            return { logCtx, result: Err(new ActionExecutionError({ code: 'unknown_action', message: 'Action not found' })) };
        }

        functionSource = resolved.kind === 'deployed' ? resolved.config.source : 'catalog';
        functionVersion = resolved.kind === 'deployed' ? resolved.config.version : resolved.tool.version;

        if (resolved.kind === 'deployed' && !resolved.config.enabled) {
            return {
                logCtx,
                functionSource,
                functionVersion,
                result: Err(new ActionExecutionError({ code: 'disabled_action', message: 'The action is disabled' }))
            };
        }

        const rejected = mcpInput && typeof input === 'string' && expectsStructuredInput(resolved);
        const loggedSyncConfig = resolved.kind === 'deployed' ? { id: resolved.config.id, name: resolved.config.sync_name } : { name: resolved.tool.name };

        span.setTag('nango.actionName', actionName)
            .setTag('nango.connectionId', connectionId)
            .setTag('nango.environmentId', environment.id)
            .setTag('nango.providerConfigKey', providerConfigKey)
            .setTag('nango.actionKind', resolved.kind);

        logCtx = await logContextGetter.create(
            { operation: { type: 'action', action: 'run' }, expiresAt: defaultOperationExpiration.action(), actor },
            {
                account,
                environment,
                integration: { id: provider.id!, name: connection.provider_config_key, provider: provider.provider },
                connection: { id: connection.id, name: connection.connection_id },
                syncConfig: loggedSyncConfig,
                meta: {
                    ...logMeta,
                    ...(debounce && { dedup_key: debounce.key }),
                    ...truncateJson({ input: !rejected && envs.NANGO_LOG_FUNCTION_INPUT ? input : 'REDACTED' })
                }
            }
        );
        logCtx.attachSpan(new OtlpSpan(logCtx.operation));

        if (rejected) {
            const error = new ActionExecutionError({
                code: 'invalid_input',
                message: 'The input was a string. Retry with the JSON object or array specified by the schema, without encoding it as a string.'
            });
            await logCtx.error(error.message);
            await logCtx.failed();
            return { logCtx, functionSource, functionVersion, result: Err(error) };
        }

        if (mcpInput && hasUndeclaredInputField(resolved, input)) {
            void logCtx.warn('The input contains fields outside the action schema. Nango passed the input through unchanged.');
        }

        const actionResponse = await getOrchestrator().triggerAction({
            accountId: account.id,
            connection,
            actionName,
            input,
            async: isAsync,
            retryMax,
            maxConcurrency: envs.ACTION_ENVIRONMENT_MAX_CONCURRENCY,
            debounce,
            logCtx
        });

        if (actionResponse.isErr()) {
            span.setTag('nango.error', actionResponse.error);
            await logCtx.failed();
            return {
                logCtx,
                functionSource,
                functionVersion,
                result: Err(new ActionExecutionError({ code: 'action_failed', message: actionResponse.error.message, nangoError: actionResponse.error }))
            };
        }

        if ('debounced' in actionResponse.value) {
            void logCtx.warn('The action did not run because its dedup key was already used', { status: actionResponse.value.debounced.status });
            await (actionResponse.value.debounced.status === 'succeeded' ? logCtx.success() : logCtx.failed());
            return { logCtx, functionSource, functionVersion, result: Ok(actionResponse.value) };
        }

        void pubsub.publisher.publish({
            subject: 'usage',
            type: 'usage.actions',
            idempotencyKey: logCtx.id,
            payload: {
                value: 1,
                properties: {
                    accountId: account.id,
                    connectionId: connection.connection_id,
                    environmentId: environment.id,
                    environmentName: environment.name,
                    integrationId: providerConfigKey,
                    actionName
                }
            }
        });

        return { logCtx, functionSource, functionVersion, result: Ok(actionResponse.value) };
    } catch (err) {
        span.setTag('nango.error', err);
        if (logCtx) {
            void logCtx.error('Failed to run action', { error: err });
            await logCtx.failed();
        }
        return { logCtx, functionSource, functionVersion, result: Err(new ActionExecutionError({ code: 'internal_error', message: 'Failed to run action' })) };
    }
}
