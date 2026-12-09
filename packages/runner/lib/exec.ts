import { Buffer } from 'buffer';
import * as crypto from 'crypto';
import * as vm from 'node:vm';
import * as url from 'url';

import { isAxiosError } from 'axios';
import tracer from 'dd-trace';
import * as soap from 'soap';
import * as unzipper from 'unzipper';
import * as zod from 'zod';

import { ActionError, ExecutionError, SDKError } from '@nangohq/runner-sdk';
import { describeResult, storedAgentSessionResultOutput } from '@nangohq/shared';
import { Err, errorToObject, isEnterprise, Ok, truncateJson } from '@nangohq/utils';

import { botbuilder } from './botbuilder.js';
import { PersistClient } from './clients/persist.js';
import { logger } from './logger.js';
import { MapLocks } from './sdk/locks.js';
import { createFunctionFacade, instrumentSDK, NangoActionRunner, NangoSyncRunner } from './sdk/sdk.js';
import { createTelemetryRecorder } from './telemetry.js';
import { compileTransform } from './transform.js';

import type { Locks } from './sdk/locks.js';
import type { CreateAnyResponse } from '@nangohq/runner-sdk';
import type { NangoProps, Result, RunnerOutput } from '@nangohq/types';

interface ScriptExports {
    onWebhookPayloadReceived?: (nango: NangoSyncRunner, payload?: object) => Promise<unknown>;
    default: ((nango: NangoActionRunner | NangoSyncRunner, payload?: object) => Promise<unknown>) | CreateAnyResponse;
}

function formatStackTrace(stack: string | undefined, filename: string): string[] {
    if (!stack) {
        return [];
    }
    return stack
        .split('\n')
        .filter((s, i) => i === 0 || s.includes(filename))
        .map((s) => s.trim())
        .slice(0, 10);
}

function assertOutputSizeAllowed(output: unknown, additionalMessage?: string): void {
    if (!output || isEnterprise) {
        return;
    }

    const outputSizeInBytes = Buffer.byteLength(JSON.stringify(output), 'utf8');
    const maxSizeInBytes = 2 * 1024 * 1024; // 2MB
    if (outputSizeInBytes > maxSizeInBytes) {
        throw new Error(
            `Output size is too large: ${outputSizeInBytes} bytes. Maximum allowed size is ${maxSizeInBytes} bytes (2MB).${additionalMessage ? ` ${additionalMessage}` : ''}`
        );
    }
}

function loadModule({ code, filename }: { code: string; filename: string }): ScriptExports {
    const wrappedCode = `(function() { var module = { exports: {} }; var exports = module.exports; ${code}
        return module.exports;
    })();
    `;
    const sandbox: vm.Context = {
        // disable console in the sandboxed code
        constructor: undefined,
        console: new Proxy(
            {},
            {
                get: () => () => {} // Returns no-op function for any console method
            }
        ),
        require: (moduleName: string) => {
            switch (moduleName) {
                case 'url':
                case 'node:url':
                    return url;
                case 'crypto':
                case 'node:crypto':
                    return crypto;
                case 'zod':
                    return zod;
                case 'botbuilder':
                    return botbuilder;
                case 'soap':
                    return soap;
                case 'unzipper':
                    return unzipper;
                default:
                    throw new Error(`Module '${moduleName}' is not allowed`);
            }
        },
        Buffer,
        setTimeout,
        Error,
        URL,
        URLSearchParams
    };
    Object.setPrototypeOf(sandbox, null);

    const context = vm.createContext(sandbox, {
        codeGeneration: {
            strings: false,
            wasm: false
        }
    });
    return new vm.Script(wrappedCode, { filename }).runInContext(context) as ScriptExports;
}

class AgentSessionResultNotFoundError extends SDKError {
    code = 'agent_session_result_not_found';
}

async function loadAgentSessionResult({
    persistClient,
    nangoProps,
    sessionId,
    recordId
}: {
    persistClient: PersistClient;
    nangoProps: NangoProps;
    sessionId: string;
    recordId: string;
}): Promise<unknown> {
    const res = await persistClient.getAgentSessionResult({
        environmentId: nangoProps.environmentId,
        nangoConnectionId: nangoProps.nangoConnectionId,
        sessionId,
        recordId
    });
    if (res.isErr()) {
        throw res.error;
    }
    if (!res.value.record) {
        throw new AgentSessionResultNotFoundError({ message: 'The stored result was not found. It may have been deleted with its session.' });
    }
    return res.value.record['data'];
}

// jobs and the orchestrator take requests up to 10 MB, and a result that was not stored goes back through both.
const MAX_UNSTORED_RESULT_BYTES = 8 * 1024 * 1024;

/**
 * Null when no store was asked, so the usual output checks apply. Otherwise what goes back in place of the result.
 * The tool has already run, so a failed store returns the result itself rather than failing the run.
 */
async function agentSessionOutput({
    persistClient,
    nangoProps,
    output
}: {
    persistClient: PersistClient;
    nangoProps: NangoProps;
    output: unknown;
}): Promise<{ output: unknown } | null> {
    const session = nangoProps.agentSession;
    const request = session?.storeResult;
    if (!session || !request) {
        return null;
    }
    const sessionId = session.id;
    const body = JSON.stringify(output ?? null);
    const bytes = Buffer.byteLength(body, 'utf8');
    if (bytes <= request.inlineMaxBytes) {
        return { output };
    }
    if (bytes > request.maxBytes) {
        if (isEnterprise) {
            return { output };
        }
        throw new Error(`Output size is too large: ${bytes} bytes. Maximum allowed size is ${request.maxBytes} bytes.`);
    }

    const res = await persistClient.postAgentSessionResult({
        environmentId: nangoProps.environmentId,
        nangoConnectionId: nangoProps.nangoConnectionId,
        sessionId,
        recordId: request.recordId,
        toolName: request.toolName,
        body
    });
    if (res.isErr()) {
        logger.error('Failed to store agent session result', { error: res.error, sessionId });
        if (bytes > MAX_UNSTORED_RESULT_BYTES) {
            throw new Error(`The result could not be stored, and at ${bytes} bytes it is too large to return directly.`);
        }
        return { output };
    }

    const { shape, sample } = describeResult(output);
    return { output: storedAgentSessionResultOutput({ recordId: request.recordId, bytes, shape, sample }) };
}

export async function exec({
    nangoProps,
    code,
    codeParams,
    abortController = new AbortController(),
    locks = new MapLocks()
}: {
    nangoProps: NangoProps;
    code: string;
    codeParams?: object | undefined;
    abortController?: AbortController;
    locks?: Locks;
}): Promise<Result<RunnerOutput, ExecutionError>> {
    const persistClient = new PersistClient(nangoProps);
    const telemetryRecorder = createTelemetryRecorder({
        environmentId: nangoProps.environmentId,
        exportRunnerTelemetry: nangoProps.runnerFlags.exportRunnerTelemetry,
        persistClient
    });
    const rawNango = (() => {
        switch (nangoProps.scriptType) {
            case 'sync':
            case 'webhook':
                return new NangoSyncRunner(nangoProps, { persistClient, telemetryRecorder, locks });
            case 'action':
            case 'on-event':
            case 'function':
                return new NangoActionRunner(nangoProps, { persistClient, telemetryRecorder, locks });
        }
    })();
    const nango = process.env['NANGO_TELEMETRY_SDK'] ? instrumentSDK(rawNango) : rawNango;
    nango.abortSignal = abortController.signal;

    const functionNango = createFunctionFacade(nango);

    const filename = `${nangoProps.syncConfig.sync_name}-${nangoProps.providerConfigKey}.cjs`;

    return await tracer.trace<Promise<Result<RunnerOutput, ExecutionError>>>('nango.runner.exec', async (span) => {
        span.setTag('accountId', nangoProps.team?.id)
            .setTag('environmentId', nangoProps.environmentId)
            .setTag('connectionId', nangoProps.connectionId)
            .setTag('providerConfigKey', nangoProps.providerConfigKey)
            .setTag('syncId', nangoProps.syncId);

        try {
            if (nangoProps.execMode === 'transform' && nangoProps.scriptType !== 'function') {
                throw new Error('Only a function can run in transform mode');
            }
            const scriptExports =
                nangoProps.execMode === 'transform'
                    ? { default: compileTransform({ code, filename, timeoutMs: nangoProps.lifecycle?.killAfterMs }) }
                    : loadModule({ code, filename });

            const def = scriptExports.default;
            const isZeroYaml = typeof def === 'object';
            const isNangoYaml = !isZeroYaml && typeof scriptExports.default === 'function';

            if (!isZeroYaml && !isNangoYaml) {
                throw new Error(`Invalid script exports`);
            }
            if (
                isZeroYaml &&
                nangoProps.scriptType !== 'function' &&
                (!nangoProps.syncConfig.sdk_version || !nangoProps.syncConfig.sdk_version.includes('-zero'))
            ) {
                throw new Error(`Invalid script configuration`);
            }

            if (nangoProps.scriptType === 'webhook') {
                if (isZeroYaml) {
                    const payload = def;
                    if (payload.type !== 'sync') {
                        throw new Error('Incorrect script loaded for webhook');
                    }
                    if (!payload.onWebhook) {
                        throw new Error(`Missing onWebhook function`);
                    }

                    const output = await payload.onWebhook(functionNango as any, codeParams);
                    return Ok({
                        output,
                        telemetryBag: nango.telemetryBag,
                        checkpoints: nango.getCheckpointRange()
                    });
                } else {
                    if (!scriptExports.onWebhookPayloadReceived) {
                        const content = `There is no onWebhookPayloadReceived export for ${nangoProps.syncId}`;

                        throw new Error(content);
                    }

                    const output = await scriptExports.onWebhookPayloadReceived(functionNango as NangoSyncRunner, codeParams);
                    return Ok({
                        output,
                        telemetryBag: nango.telemetryBag,
                        checkpoints: nango.getCheckpointRange()
                    });
                }
            }

            // Function
            if (nangoProps.scriptType === 'function') {
                if (!isZeroYaml || def.type !== 'function') {
                    throw new Error('Failed to load function');
                }
                if (!def.exec) {
                    throw new Error('Missing exec function');
                }

                const session = nangoProps.agentSession;
                const trigger = session?.input
                    ? {
                          ...codeParams,
                          input: await loadAgentSessionResult({ persistClient, nangoProps, sessionId: session.id, recordId: session.input.recordId })
                      }
                    : codeParams;

                const output = await def.exec(functionNango as any, trigger as any);
                const forSession = await agentSessionOutput({ persistClient, nangoProps, output });
                if (!forSession) {
                    assertOutputSizeAllowed(output);
                }
                return Ok({
                    output: (forSession ? forSession.output : output) ?? null,
                    telemetryBag: nango.telemetryBag,
                    checkpoints: nango.getCheckpointRange()
                });
            }

            // Action
            if (nangoProps.scriptType === 'action') {
                let inputParams = codeParams;
                if (typeof codeParams === 'object' && Object.keys(codeParams).length === 0) {
                    inputParams = undefined;
                }

                let output: unknown;
                if (isZeroYaml) {
                    const payload = def;
                    if (payload.type !== 'action') {
                        throw new Error('Incorrect script loaded for action');
                    }
                    if (!payload.exec) {
                        throw new Error(`Missing exec function`);
                    }
                    output = await payload.exec(functionNango, codeParams);
                } else {
                    output = await def(functionNango, inputParams);
                }

                const forSession = await agentSessionOutput({ persistClient, nangoProps, output });
                if (!forSession) {
                    assertOutputSizeAllowed(output, 'See the deprecation announcement: https://nango.dev/docs/updates/changelog#august-22-2025');
                }

                return Ok({
                    output: forSession ? forSession.output : output,
                    telemetryBag: nango.telemetryBag,
                    checkpoints: nango.getCheckpointRange()
                });
            }

            // On-event
            if (nangoProps.scriptType === 'on-event') {
                let output: unknown;
                if (isZeroYaml) {
                    const payload = def;
                    if (payload.type !== 'onEvent') {
                        throw new Error('Incorrect script loaded for action');
                    }
                    if (!payload.exec) {
                        throw new Error(`Missing exec function`);
                    }
                    output = await payload.exec(functionNango as any);
                } else {
                    output = await def(functionNango);
                }
                return Ok({ output, telemetryBag: nango.telemetryBag });
            }

            // Sync
            await (nango as NangoSyncRunner).clearRecordsIfNeeded();
            if (isZeroYaml) {
                const payload = def;
                if (payload.type !== 'sync') {
                    throw new Error('Incorrect script loaded for sync');
                }
                if (!payload.exec) {
                    throw new Error(`Missing exec function`);
                }

                await payload.exec(functionNango as any);
                return Ok({
                    output: true,
                    telemetryBag: nango.telemetryBag,
                    checkpoints: nango.getCheckpointRange()
                });
            } else {
                await def(functionNango);
                return Ok({
                    output: true,
                    telemetryBag: nango.telemetryBag,
                    checkpoints: nango.getCheckpointRange()
                });
            }
        } catch (err) {
            if (err instanceof ActionError) {
                // It's not a mistake, we don't want to report user generated error
                // span.setTag('error', error);
                const { type, payload } = err;
                return Err(
                    new ExecutionError({
                        type,
                        payload: truncateJson(
                            Array.isArray(payload) || (typeof payload !== 'object' && payload !== null) ? { message: payload } : payload || {}
                        ), // TODO: fix ActionError so payload is always an object
                        status: 500,
                        telemetryBag: nango.telemetryBag,
                        checkpoints: nango.getCheckpointRange()
                    })
                );
            }

            if (err instanceof SDKError) {
                span.setTag('error', err);
                return Err(
                    new ExecutionError({
                        type: err.code,
                        payload: truncateJson(err.payload),
                        status: 500,
                        telemetryBag: nango.telemetryBag,
                        checkpoints: nango.getCheckpointRange()
                    })
                );
            } else if (isAxiosError<unknown, unknown>(err)) {
                // isAxiosError lets us use something the shape of an axios error in
                // testing, which is handy with how strongly typed everything is

                span.setTag('error', err);
                if (err.response) {
                    const maybeData = err.response.data;

                    let errorResponse: unknown = {};
                    if (maybeData && typeof maybeData === 'object' && 'payload' in maybeData) {
                        errorResponse = maybeData.payload as Record<string, unknown>;
                    } else {
                        errorResponse = maybeData;
                    }

                    const headers = Object.fromEntries(
                        Object.entries(err.response.headers)
                            .map<[string, string]>(([k, v]) => [k.toLowerCase(), String(v)])
                            .filter(([k]) => k === 'content-type' || k.startsWith('x-rate'))
                    );

                    const responseBody: Record<string, unknown> = truncateJson(
                        errorResponse && typeof errorResponse === 'object' ? (errorResponse as Record<string, unknown>) : { message: errorResponse }
                    );

                    let type = 'script_http_error';
                    // If the error is a rate limit error from Nango API, we return a specific type/message
                    if (err.response.status === 429 && err.response.config.url) {
                        const url = new URL(err.response.config.url);
                        if (url.hostname === 'api.nango.dev' || url.hostname === 'localhost') {
                            type = 'script_api_rate_limit_error';
                        }
                    }

                    return Err(
                        new ExecutionError({
                            type,
                            payload: responseBody,
                            status: err.response.status,
                            additional_properties: {
                                upstream_response: {
                                    status: err.response.status,
                                    headers,
                                    body: responseBody
                                }
                            },
                            telemetryBag: nango.telemetryBag,
                            checkpoints: nango.getCheckpointRange()
                        })
                    );
                } else {
                    const tmp = errorToObject(err);
                    const stacktrace = formatStackTrace(tmp.stack, filename);

                    return Err(
                        new ExecutionError({
                            type: 'script_network_error',
                            payload: truncateJson({
                                name: tmp.name || 'Error',
                                code: tmp.code,
                                message: tmp.message,
                                ...(stacktrace.length > 0 ? { stacktrace } : {})
                            }),
                            status: 500,
                            telemetryBag: nango.telemetryBag,
                            checkpoints: nango.getCheckpointRange()
                        })
                    );
                }
            } else if (err instanceof Error) {
                const tmp = errorToObject(err);
                span.setTag('error', tmp);

                const stacktrace = formatStackTrace(tmp.stack, filename);

                return Err(
                    new ExecutionError({
                        type: 'script_internal_error',
                        payload: truncateJson({
                            name: tmp.name || 'Error',
                            code: tmp.code,
                            message: tmp.message,
                            ...(stacktrace.length > 0 ? { stacktrace } : {})
                        }),
                        status: 500,
                        telemetryBag: nango.telemetryBag,
                        checkpoints: nango.getCheckpointRange()
                    })
                );
            } else {
                const tmp = errorToObject(!err || typeof err !== 'object' ? new Error(JSON.stringify(err)) : err);
                span.setTag('error', tmp);

                const stacktrace = formatStackTrace(tmp.stack, filename);

                return Err(
                    new ExecutionError({
                        type: 'script_internal_error',
                        payload: truncateJson({
                            name: tmp.name || 'Error',
                            code: tmp.code,
                            message: tmp.message,
                            ...(stacktrace.length > 0 ? { stacktrace } : {})
                        }),
                        status: 500,
                        telemetryBag: nango.telemetryBag,
                        checkpoints: nango.getCheckpointRange()
                    })
                );
            }
        } finally {
            try {
                await nango.releaseAllLocks();
            } catch (err) {
                logger.warning('Failed to release all locks', { reason: err });
            }
            await telemetryRecorder
                .shutdown({ timeoutMs: 5000 })
                .catch((err: unknown) => logger.error('Failed to cleanly shutdown telemetry recorder', { reason: err }));
            span.finish();
        }
    });
}
