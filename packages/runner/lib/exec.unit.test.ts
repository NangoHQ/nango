import { afterEach, describe, expect, it, vi } from 'vitest';

import { parseStoredAgentSessionResultOutput } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';

import { PersistClient } from './clients/persist.js';
import { exec } from './exec.js';
import { MapLocks } from './sdk/locks.js';

import type { DBSyncConfig, NangoProps, NangoRecord } from '@nangohq/types';

function getNangoProps(): NangoProps {
    return {
        scriptType: 'sync',
        host: 'http://localhost:3003',
        connectionId: 'connection-id',
        environmentId: 1,
        environmentName: 'dev',
        providerConfigKey: 'provider-config-key',
        provider: 'provider',
        activityLogId: '1',
        secretKey: 'secret-key',
        nangoConnectionId: 1,
        syncId: 'sync-id',
        syncJobId: 1,
        lastSyncDate: new Date(),
        attributes: {},
        track_deletes: false,
        syncConfig: {} as DBSyncConfig,
        debug: false,
        startedAt: new Date(),
        team: { id: 1, name: 'dev' },
        logger: { level: 'off' },
        runnerFlags: {
            validateActionInput: false,
            validateActionOutput: false,
            validateSyncMetadata: false,
            validateSyncRecords: false,
            exportRunnerTelemetry: false
        },
        endUser: null,
        heartbeatTimeoutSecs: 30
    };
}

describe('Exec', () => {
    it('executes a function', async () => {
        const nangoProps = {
            ...getNangoProps(),
            scriptType: 'function' as const,
            syncId: undefined,
            syncJobId: undefined,
            variant: 'canary',
            syncConfig: { sync_name: 'my-function' } as DBSyncConfig
        };
        const code = `
        exports.default = {
            type: 'function',
            exec: async (nango, trigger) => ({ kind: trigger.kind, value: trigger.input.value, variant: nango.getVariant() })
        }
        `;
        const trigger = {
            kind: 'invoke',
            input: { value: 42 },
            connection: { connectionId: 'connection-id', integrationId: 'provider-config-key' }
        };

        const res = await exec({ nangoProps, code, codeParams: trigger });

        expect(res.unwrap().output).toEqual({ kind: 'invoke', value: 42, variant: 'canary' });
    });

    describe('function with a stored agent session result', () => {
        const ref = { sessionId: '0b5ff4f1-8d3b-4e0a-9d4c-3f0d6c1b2a10', recordId: '5c1f7c0e-2f3a-4c59-8f0b-7a6f1d2e3b4c' };
        const propsWithoutRef = {
            ...getNangoProps(),
            scriptType: 'function' as const,
            syncId: undefined,
            syncJobId: undefined,
            syncConfig: { sync_name: 'inline' } as DBSyncConfig
        };
        const nangoProps = { ...propsWithoutRef, agentSession: { id: ref.sessionId, input: { recordId: ref.recordId } } };
        const code = `
        exports.default = {
            type: 'function',
            exec: async (nango, trigger) => ({ kind: trigger.kind, count: trigger.input.emails.length })
        }
        `;

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it('runs the function with the stored result as its input', async () => {
            const getResult = vi.spyOn(PersistClient.prototype, 'getAgentSessionResult').mockResolvedValueOnce(
                Ok({
                    record: {
                        id: ref.recordId,
                        tool: 'list-emails',
                        storedAt: '2026-11-19T00:00:00.000Z',
                        data: { emails: ['a', 'b', 'c'] },
                        _nango_metadata: {} as NangoRecord['_nango_metadata']
                    }
                })
            );

            const res = await exec({ nangoProps, code, codeParams: { kind: 'invoke', input: { ignored: true } } });

            expect(res.unwrap().output).toEqual({ kind: 'invoke', count: 3 });
            expect(getResult).toHaveBeenCalledWith({ environmentId: 1, nangoConnectionId: 1, ...ref });
        });

        it('fails before running the function when the result is gone', async () => {
            vi.spyOn(PersistClient.prototype, 'getAgentSessionResult').mockResolvedValueOnce(Ok({ record: null }));

            const res = await exec({ nangoProps, code, codeParams: { kind: 'invoke', input: {} } });
            if (res.isOk()) {
                throw new Error('Expected an error');
            }

            expect(res.error.toJSON()).toMatchObject({ type: 'agent_session_result_not_found', status: 500 });
        });

        it('does not read from persist without a reference', async () => {
            const getResult = vi.spyOn(PersistClient.prototype, 'getAgentSessionResult');

            const res = await exec({
                nangoProps: propsWithoutRef,
                code,
                codeParams: { kind: 'invoke', input: { emails: ['a'] } }
            });

            expect(res.unwrap().output).toEqual({ kind: 'invoke', count: 1 });
            expect(getResult).not.toHaveBeenCalled();
        });
    });

    describe.each([
        {
            scriptType: 'action' as const,
            codeReturning: (count: number) => `
        exports.default = {
            type: 'action',
            exec: async () => ({ emails: Array.from({ length: ${count} }, (_, i) => 'email-' + i) })
        }
        `
        },
        {
            scriptType: 'function' as const,
            codeReturning: (count: number) => `
        exports.default = {
            type: 'function',
            exec: async () => ({ emails: Array.from({ length: ${count} }, (_, i) => 'email-' + i) })
        }
        `
        }
    ])('$scriptType asked to store its agent session result', ({ scriptType, codeReturning }) => {
        const sessionId = '0b5ff4f1-8d3b-4e0a-9d4c-3f0d6c1b2a10';
        const request = {
            recordId: '5c1f7c0e-2f3a-4c59-8f0b-7a6f1d2e3b4c',
            toolName: 'list-emails',
            inlineMaxBytes: 64,
            maxBytes: 1024
        };
        const nangoProps: NangoProps = {
            ...getNangoProps(),
            scriptType,
            syncId: undefined,
            syncJobId: undefined,
            syncConfig: { sync_name: 'list-emails', sdk_version: '0.60.0-zero' } as DBSyncConfig,
            agentSession: { id: sessionId, storeResult: request }
        };

        afterEach(() => {
            vi.restoreAllMocks();
        });

        it('returns a small result as is', async () => {
            const post = vi.spyOn(PersistClient.prototype, 'postAgentSessionResult');

            const res = await exec({ nangoProps, code: codeReturning(1) });

            expect(res.unwrap().output).toEqual({ emails: ['email-0'] });
            expect(post).not.toHaveBeenCalled();
        });

        it('stores a larger result and returns its summary', async () => {
            const post = vi.spyOn(PersistClient.prototype, 'postAgentSessionResult').mockResolvedValueOnce(Ok(undefined));

            const res = await exec({ nangoProps, code: codeReturning(20) });

            const body = JSON.stringify({ emails: Array.from({ length: 20 }, (_, i) => `email-${i}`) });
            expect(post).toHaveBeenCalledWith({
                environmentId: 1,
                nangoConnectionId: 1,
                sessionId,
                recordId: request.recordId,
                toolName: 'list-emails',
                body
            });
            const output = res.unwrap().output;
            expect(parseStoredAgentSessionResultOutput(output, request.recordId)).toMatchObject({ bytes: Buffer.byteLength(body), shape: expect.any(String) });
        });

        it('returns the result as is when it cannot be stored', async () => {
            vi.spyOn(PersistClient.prototype, 'postAgentSessionResult').mockResolvedValueOnce(Err(new Error('persist is down')));

            const res = await exec({ nangoProps, code: codeReturning(20) });

            expect(res.unwrap().output).toEqual({ emails: Array.from({ length: 20 }, (_, i) => `email-${i}`) });
        });

        it('fails a result over the stored limit without sending it', async () => {
            const post = vi.spyOn(PersistClient.prototype, 'postAgentSessionResult');

            const res = await exec({ nangoProps, code: codeReturning(200) });
            if (res.isOk()) {
                throw new Error('Expected an error');
            }

            expect(JSON.stringify(res.error.toJSON())).toContain('Output size is too large');
            expect(post).not.toHaveBeenCalled();
        });

        describe('when the result cannot be stored', () => {
            const largeProps: NangoProps = { ...nangoProps, agentSession: { id: sessionId, storeResult: { ...request, maxBytes: 75 * 1024 * 1024 } } };
            const codeReturningBytes = (bytes: number) => `
            exports.default = {
                type: '${scriptType}',
                exec: async () => ({ blob: 'x'.repeat(${bytes}) })
            }
            `;

            it('returns a result over 2 MB as is, since the tool already ran', async () => {
                vi.spyOn(PersistClient.prototype, 'postAgentSessionResult').mockResolvedValueOnce(Err(new Error('persist is down')));

                const res = await exec({ nangoProps: largeProps, code: codeReturningBytes(3 * 1024 * 1024) });

                expect((res.unwrap().output as { blob: string }).blob).toHaveLength(3 * 1024 * 1024);
            });

            it('fails a result too large to return directly', async () => {
                vi.spyOn(PersistClient.prototype, 'postAgentSessionResult').mockResolvedValueOnce(Err(new Error('persist is down')));

                const res = await exec({ nangoProps: largeProps, code: codeReturningBytes(9 * 1024 * 1024) });
                if (res.isOk()) {
                    throw new Error('Expected an error');
                }

                expect(JSON.stringify(res.error.toJSON())).toContain('could not be stored');
            });
        });
    });

    it('executes a function that uses botbuilder', async () => {
        const nangoProps = {
            ...getNangoProps(),
            scriptType: 'function' as const,
            syncId: undefined,
            syncJobId: undefined,
            syncConfig: { sync_name: 'teams-function' } as DBSyncConfig
        };
        // TeamsActivityHandler parses this payload with Zod 3 `.nonstrict()`. An extra key must not throw.
        const code = `
        exports.default = {
            type: 'function',
            exec: async () => {
                const { TeamsActivityHandler, TurnContext } = require('botbuilder').default;
                let meeting = null;
                const bot = new TeamsActivityHandler();
                bot.onTeamsMeetingStartEvent(async (parsed) => {
                    meeting = { id: parsed.id, title: parsed.title, startTime: parsed.startTime.toISOString() };
                });
                const activity = {
                    type: 'event',
                    channelId: 'msteams',
                    name: 'application/vnd.microsoft.meetingStart',
                    value: {
                        Id: 'meet-1',
                        JoinUrl: 'https://teams.example/join',
                        MeetingType: 'scheduled',
                        Title: 'Standup',
                        StartTime: '2026-10-27T09:00:00.000Z',
                        Unexpected: 'extra'
                    }
                };
                await bot.run(new TurnContext({}, activity));
                return meeting;
            }
        }
        `;

        const res = await exec({ nangoProps, code });

        expect(res.unwrap().output).toEqual({
            id: 'meet-1',
            title: 'Standup',
            startTime: '2026-10-27T09:00:00.000Z'
        });
    });

    it('execute code', async () => {
        const nangoProps = getNangoProps();
        const code = `
        f = async (nango) => {
            const s = nango.lastSyncDate.toISOString();
            const b = Buffer.from("hello world");
            const t = await Promise.resolve(setTimeout(() => {}, 5));
        };
        exports.default = f
        `;
        const res = await exec({ nangoProps, code });
        if (res.isErr()) {
            throw res.error;
        }
        expect(res.value.output).toEqual(true);
    });

    it('should return a formatted error when receiving an Error', async () => {
        const nangoProps = getNangoProps();
        const code = `
        fn = async (nango) => {
            throw new Error('foobar')
        };
        exports.default = fn
        `;
        const res = await exec({ nangoProps, code });
        if (res.isOk()) {
            throw new Error('Expected an error');
        }

        expect(res.error.toJSON()).toEqual({
            payload: {
                message: 'foobar',
                name: 'Error',
                stacktrace: ['Error: foobar', 'at fn (undefined-provider-config-key.cjs:3:19)']
            },
            status: 500,
            type: 'script_internal_error',
            additional_properties: undefined
        });
    });

    it('should not allow escaping the VM via constructor constructor', async () => {
        const nangoProps = getNangoProps();
        const code = `
        fn = async () => {
            globalThis.__proto__.constructor.constructor('return this.process')().env
            globalThis.constructor.constructor('return this.process')().env
        };
        exports.default = fn
        `;
        const res = await exec({ nangoProps, code });
        expect(res.isErr()).toEqual(true);
        if (res.isOk()) {
            throw new Error('Expected an error');
        }

        expect(res.error.toJSON()).toMatchObject({
            status: 500,
            type: 'script_internal_error'
        });
    });

    it('returns a formatted error when a function throws nango.Error', async () => {
        const nangoProps = {
            ...getNangoProps(),
            scriptType: 'function' as const,
            syncId: undefined,
            syncJobId: undefined
        };
        const code = `
        exports.default = {
            type: 'function',
            exec: async (nango) => {
                throw new nango.Error({ code: 'invalid_input', message: 'A value is missing' });
            }
        };
        `;
        const res = await exec({ nangoProps, code });
        if (res.isOk()) {
            throw new Error('Expected an error');
        }
        expect(res.error.toJSON()).toEqual({
            payload: { code: 'invalid_input', message: 'A value is missing' },
            status: 500,
            type: 'function_runtime_error',
            additional_properties: undefined
        });
    });

    it('should return a formatted error when receiving an ActionError', async () => {
        const nangoProps = getNangoProps();
        const code = `
        fn = async (nango) => {
            throw new nango.ActionError({ message: 'foobar', prop: 'foobar' })
        };
        exports.default = fn
        `;
        const res = await exec({ nangoProps, code });
        if (res.isOk()) {
            throw new Error('Expected an error');
        }
        expect(res.error.toJSON()).toEqual({
            payload: {
                message: 'foobar',
                prop: 'foobar'
            },
            status: 500,
            type: 'action_script_runtime_error',
            additional_properties: undefined
        });
    });

    it('should return a formatted error when receiving an ActionError with an array', async () => {
        const nangoProps = getNangoProps();
        const code = `
        fn = async (nango) => {
            throw new nango.ActionError([{id: "foobar"}])
        };
        exports.default = fn
        `;
        const res = await exec({ nangoProps, code });
        if (res.isOk()) {
            throw new Error('Expected an error');
        }
        expect(res.error.toJSON()).toEqual({
            payload: {
                message: [{ id: 'foobar' }]
            },
            status: 500,
            type: 'action_script_runtime_error',
            additional_properties: undefined
        });
    });

    it('should return a formatted error when receiving an invalid error', async () => {
        const nangoProps = getNangoProps();
        const code = `
        fn = async (nango) => {
            throw new Object({})
        };
        exports.default = fn
        `;
        const res = await exec({ nangoProps, code });
        if (res.isOk()) {
            throw new Error('Expected an error');
        }
        expect(res.error.toJSON()).toEqual({
            payload: {
                name: 'Error'
            },
            status: 500,
            type: 'script_internal_error',
            additional_properties: undefined
        });
    });

    it('should return a script_network_error when receiving an AxiosError (without a body)', async () => {
        const nangoProps = getNangoProps();
        const code = `
        fn = async (nango) => {
            const err = new Error("Something broke");
            err.isAxiosError = true;
            err.code = "ECONNREFUSED";

            throw err;
        };
        exports.default = fn
        `;
        const res = await exec({ nangoProps, code });
        if (res.isOk()) {
            throw new Error('Expected an error');
        }
        expect(res.error).toMatchObject({
            payload: {
                code: 'ECONNREFUSED'
            },
            status: 500,
            type: 'script_network_error',
            additional_properties: undefined
        });
    });

    it('should return a script_network_error when receiving an AxiosError (with a body)', async () => {
        const nangoProps = getNangoProps();
        const code = `
        fn = async (nango) => {
            const err = new Error("Something broke");
            err.isAxiosError = true;
            err.code = "ERR_BAD_RESPONSE";
            err.response = {
                status: 404,
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Security-Policy': 'blech',
                    'X-RateLimit-Limit': '100',
                },
                data: { error: "Not found" }
            }
            throw err;
        };
        exports.default = fn
        `;
        const res = await exec({ nangoProps, code });
        if (res.isOk()) {
            throw new Error('Expected an error');
        }
        // NB: it will fail because Nango is not running not because the website is not reachable
        // NB2: the message is different depending on the system running Node
        expect(res.error.toJSON()).toEqual({
            payload: {
                error: 'Not found'
            },
            status: 404,
            additional_properties: {
                upstream_response: {
                    body: {
                        error: 'Not found'
                    },
                    headers: {
                        'content-type': 'application/json',
                        'x-ratelimit-limit': '100'
                    },
                    status: 404
                }
            },
            type: 'script_http_error'
        });
    });

    it('should truncate a large error', async () => {
        const nangoProps = getNangoProps();
        const code = `
        fn = async (nango) => {
            throw new nango.ActionError({
                message: "A manual error",
                reason: "a".repeat(1_000_000),
            });
        };
        exports.default = fn
        `;
        const res = await exec({ nangoProps, code });
        if (res.isOk()) {
            throw new Error('Expected an error');
        }
        expect(res.error.toJSON()).toStrictEqual({
            payload: {
                message: 'A manual error'
            },
            status: 500,
            type: 'action_script_runtime_error',
            additional_properties: undefined
        });
    });

    it('should redact Authorization', async () => {
        const nangoProps = getNangoProps();
        const code = `
        fn = async (nango) => {
            throw new nango.ActionError({
                message: "A manual error",
                Authorization: 'a very secret secret'
            });
        };
        exports.default = fn
        `;
        const res = await exec({ nangoProps, code });
        if (res.isOk()) {
            throw new Error('Expected an error');
        }
        expect(res.error.toJSON()).toStrictEqual({
            payload: {
                message: 'A manual error',
                Authorization: '[Redacted]'
            },
            status: 500,
            type: 'action_script_runtime_error',
            additional_properties: undefined
        });
    });

    it('should truncate caught AxiosError', async () => {
        const nangoProps = getNangoProps();
        const code = `
        fn = async (nango) => {
            try {
                await nango.getConnection();
            } catch (err) {
                throw new nango.ActionError({
                    message: "A manual error",
                    reason: err,
                });
            }
        };
        exports.default = fn
        `;
        const res = await exec({ nangoProps, code });
        if (res.isOk()) {
            throw new Error('Expected an error');
        }
        expect(res.error.toJSON()).toStrictEqual({
            payload: {
                message: 'A manual error',
                reason: expect.objectContaining({
                    code: expect.any(String),
                    config: expect.objectContaining({
                        headers: expect.objectContaining({
                            Authorization: '[Redacted]',
                            'User-Agent': expect.any(String)
                        }),
                        metadata: { startTime: expect.toBeIsoDate() },
                        method: 'get',
                        url: 'http://localhost:3003/connections/connection-id'
                    }),
                    message: expect.any(String),
                    name: expect.any(String)
                })
            },
            status: 500,
            type: 'action_script_runtime_error',
            additional_properties: undefined
        });
    });
    it('should release all locks when completing successfully', async () => {
        const nangoProps = getNangoProps();
        const locks = new MapLocks();
        const owner = nangoProps.activityLogId;
        const code = `
        fn = async (nango) => {
            await nango.tryAcquireLock({ key: 'test-lock-1', ttlMs: 1000 });
            await nango.tryAcquireLock({ key: 'test-lock-2', ttlMs: 1000 });
            return 'done'
        };
        exports.default = fn
        `;
        const res = await exec({ nangoProps, code, locks });
        if (res.isErr()) {
            throw res.error;
        }

        const res1 = await locks.hasLock({ owner, key: 'test-lock-1' });
        expect(res1.unwrap()).toEqual(false);
        const res2 = await locks.hasLock({ owner, key: 'test-lock-1' });
        expect(res2.unwrap()).toEqual(false);
    });

    it('should release all locks when failing', async () => {
        const nangoProps = getNangoProps();
        const locks = new MapLocks();
        const owner = nangoProps.activityLogId;
        const code = `
        fn = async (nango) => {
            await nango.tryAcquireLock({ key: 'test-lock-1', ttlMs: 1000 });
            await nango.tryAcquireLock({ key: 'test-lock-2', ttlMs: 1000 });
            throw new Error('foobar')
        };
        exports.default = fn
        `;
        await exec({ nangoProps, code, locks });

        const res1 = await locks.hasLock({ owner, key: 'test-lock-1' });
        expect(res1.unwrap()).toEqual(false);
        const res2 = await locks.hasLock({ owner, key: 'test-lock-1' });
        expect(res2.unwrap()).toEqual(false);
    });
});
