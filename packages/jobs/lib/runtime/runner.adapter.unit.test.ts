import { generateKeyPairSync } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
    exportRunnerPublicKey,
    INTERNAL_SERVICE_AUDIENCE_JOBS,
    INTERNAL_SERVICE_AUDIENCE_RUNNER,
    INTERNAL_SERVICE_ISSUER_JOBS,
    keyRegistryFromPublicKeys,
    verifyInternalServiceToken,
    verifyRunnerDispatchToken,
    verifyTaskCapabilityToken
} from '@nangohq/internal-auth';
import { Ok } from '@nangohq/utils';

import { SyncConflictError } from './adapter.js';
import { RunnerRuntimeAdapter } from './runner.adapter.js';

import type { NangoProps } from '@nangohq/types';

const { getRunnerMock, getRunnersMock, mockEnvs } = vi.hoisted(() => ({
    getRunnerMock: vi.fn(),
    getRunnersMock: vi.fn(),
    mockEnvs: {
        NANGO_INTERNAL_AUTH_SIGNING_KEY: undefined as string | undefined,
        NANGO_INTERNAL_AUTH_REQUIRED: false,
        NANGO_INTERNAL_AUTH_JOBS_PRIVATE_KEY: undefined as string | undefined,
        NANGO_INTERNAL_AUTH_JOBS_KEY_ID: undefined as string | undefined,
        NANGO_INTERNAL_AUTH_OMIT_SECRET_KEY: false
    }
}));

vi.mock('../env.js', () => ({
    envs: mockEnvs
}));

vi.mock('@nangohq/nango-runner', () => ({
    isSyncConflictError: (err: unknown) => (err as { data?: { code?: string } } | undefined)?.data?.code === 'CONFLICT'
}));

vi.mock('../runner/runner.js', () => ({
    getRunner: getRunnerMock,
    getRunners: getRunnersMock
}));

vi.mock('@nangohq/utils', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...(actual as object),
        getLogger: vi.fn(() => ({
            info: vi.fn(),
            error: vi.fn(),
            warn: vi.fn(),
            warning: vi.fn(),
            debug: vi.fn()
        }))
    };
});

const originalEnv = { ...process.env };

afterEach(() => {
    process.env = { ...originalEnv };
});

function minimalNangoProps(): NangoProps {
    return {
        logger: { level: 'info' },
        scriptType: 'sync',
        connectionId: 'conn-1',
        nangoConnectionId: 1,
        environmentId: 1,
        environmentName: 'dev',
        providerConfigKey: 'google',
        provider: 'google',
        team: { id: 1, name: 'team' },
        syncId: 'sync-1',
        syncConfig: {
            id: 1,
            sync_name: 'test-sync',
            type: 'sync',
            environment_id: 1,
            models: [],
            file_location: '/tmp',
            nango_config_id: 1,
            active: true,
            runs: null,
            track_deletes: false,
            auto_start: false,
            enabled: true,
            webhook_subscriptions: [],
            model_schema: null,
            models_json_schema: {},
            created_at: new Date(),
            updated_at: new Date(),
            version: '1',
            attributes: {},
            source: 'repo',
            input: null,
            sync_type: null,
            metadata: {},
            sdk_version: null,
            features: []
        },
        activityLogId: 'log-1',
        secretKey: 'sk',
        debug: false,
        startedAt: new Date(),
        endUser: null,
        runnerFlags: {
            validateActionInput: false,
            validateActionOutput: false,
            validateWebhookInput: false,
            validateWebhookOutput: false,
            validateSyncRecords: false,
            validateSyncMetadata: false,
            exportRunnerTelemetry: false
        }
    } as NangoProps;
}

describe('RunnerRuntimeAdapter internal auth', () => {
    const startMutate = vi.fn().mockResolvedValue(true);
    beforeEach(() => {
        vi.clearAllMocks();
        startMutate.mockResolvedValue(true);
        getRunnerMock.mockResolvedValue(Ok({ url: 'http://runner', client: { start: { mutate: startMutate } } }));
        mockEnvs.NANGO_INTERNAL_AUTH_SIGNING_KEY = undefined;
    });

    afterEach(() => {
        mockEnvs.NANGO_INTERNAL_AUTH_SIGNING_KEY = undefined;
        mockEnvs.NANGO_INTERNAL_AUTH_JOBS_PRIVATE_KEY = undefined;
        mockEnvs.NANGO_INTERNAL_AUTH_JOBS_KEY_ID = undefined;
        mockEnvs.NANGO_INTERNAL_AUTH_OMIT_SECRET_KEY = false;
    });

    it('omits internalAuthToken when the signing key is unset', async () => {
        const adapter = new RunnerRuntimeAdapter();
        const result = await adapter.invoke({ taskId: 'task-1', nangoProps: minimalNangoProps(), code: 'code', codeParams: {} });
        expect(result.isOk()).toBe(true);
        expect(startMutate).toHaveBeenCalledWith(
            expect.objectContaining({
                taskId: 'task-1',
                code: 'code'
            })
        );
        expect(startMutate.mock.calls[0]?.[0]).not.toHaveProperty('internalAuthToken');
    });

    it('passes internalAuthToken on start when the signing key is set', async () => {
        mockEnvs.NANGO_INTERNAL_AUTH_SIGNING_KEY = 'sign';
        const adapter = new RunnerRuntimeAdapter();
        const result = await adapter.invoke({ taskId: 'task-1', nangoProps: minimalNangoProps(), code: 'code', codeParams: {} });
        expect(result.isOk()).toBe(true);
        const internalAuthToken = startMutate.mock.calls[0]?.[0].internalAuthToken as string;
        expect(internalAuthToken).toEqual(expect.stringMatching(/^eyJ/));
        expect(verifyInternalServiceToken(internalAuthToken, INTERNAL_SERVICE_AUDIENCE_JOBS, 'sign')).toMatchObject({
            op: 'task',
            taskId: 'task-1',
            audience: INTERNAL_SERVICE_AUDIENCE_JOBS
        });
        expect(getRunnerMock).toHaveBeenCalledWith(1, expect.objectContaining({ token: expect.stringMatching(/^eyJ/) }));
        const dispatchToken = getRunnerMock.mock.calls[0]?.[1]?.token as string;
        expect(verifyRunnerDispatchToken(dispatchToken, INTERNAL_SERVICE_AUDIENCE_RUNNER, exportRunnerPublicKey('sign'))).toMatchObject({
            op: 'task',
            taskId: 'task-1',
            audience: INTERNAL_SERVICE_AUDIENCE_RUNNER
        });
    });

    it('passes a runner-audience token to getRunners on cancel when the signing key is set', async () => {
        mockEnvs.NANGO_INTERNAL_AUTH_SIGNING_KEY = 'sign';
        const abortMutate = vi.fn().mockResolvedValue(true);
        getRunnersMock.mockResolvedValue(Ok([{ client: { abort: { mutate: abortMutate } } }]));
        const adapter = new RunnerRuntimeAdapter();
        const result = await adapter.cancel({ taskId: 'task-1', nangoProps: minimalNangoProps() });
        expect(result.isOk()).toBe(true);
        expect(getRunnersMock).toHaveBeenCalledWith(1, expect.objectContaining({ token: expect.stringMatching(/^eyJ/) }));
        const dispatchToken = getRunnersMock.mock.calls[0]?.[1]?.token as string;
        expect(verifyRunnerDispatchToken(dispatchToken, INTERNAL_SERVICE_AUDIENCE_RUNNER, exportRunnerPublicKey('sign'))).toMatchObject({
            op: 'task',
            taskId: 'task-1'
        });
    });

    it('sends the capability token and drops secretKey when omit is set', async () => {
        const { publicKey, privateKey } = generateKeyPairSync('ed25519');
        const raw = Buffer.from(publicKey.export({ format: 'der', type: 'spki' }))
            .subarray(12)
            .toString('base64url');
        mockEnvs.NANGO_INTERNAL_AUTH_JOBS_PRIVATE_KEY = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
        mockEnvs.NANGO_INTERNAL_AUTH_JOBS_KEY_ID = 'jobs-2026-09';
        mockEnvs.NANGO_INTERNAL_AUTH_OMIT_SECRET_KEY = true;
        const adapter = new RunnerRuntimeAdapter();
        const result = await adapter.invoke({ taskId: 'task-1', nangoProps: minimalNangoProps(), code: 'code', codeParams: {} });
        expect(result.isOk()).toBe(true);
        const sent = startMutate.mock.calls[0]?.[0] as { nangoProps: { secretKey?: string; taskAuthToken?: string }; internalAuthToken?: string };
        expect(sent.nangoProps.secretKey).toBeUndefined();
        expect(sent.internalAuthToken).toEqual(expect.stringMatching(/^eyJ/));
        expect(sent.nangoProps.taskAuthToken).toBe(sent.internalAuthToken);
        const registry = keyRegistryFromPublicKeys([{ kid: 'jobs-2026-09', publicKey: raw }], INTERNAL_SERVICE_ISSUER_JOBS);
        expect(await verifyTaskCapabilityToken(sent.internalAuthToken!, INTERNAL_SERVICE_AUDIENCE_JOBS, registry)).toMatchObject({ sub: 'task:task-1' });
    });

    it('fails dispatch when omit is set and no Ed25519 key is configured', async () => {
        mockEnvs.NANGO_INTERNAL_AUTH_OMIT_SECRET_KEY = true;
        const adapter = new RunnerRuntimeAdapter();
        const result = await adapter.invoke({ taskId: 'task-1', nangoProps: minimalNangoProps(), code: 'code', codeParams: {} });
        expect(result.isErr()).toBe(true);
        expect(startMutate).not.toHaveBeenCalled();
    });
});

describe('RunnerRuntimeAdapter sync conflict', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockEnvs.NANGO_INTERNAL_AUTH_SIGNING_KEY = undefined;
    });

    it('returns a SyncConflictError when the runner refuses the start with CONFLICT', async () => {
        const conflict = Object.assign(new Error('Conflicting sync detected'), { data: { code: 'CONFLICT' } });
        getRunnerMock.mockResolvedValue(Ok({ url: 'http://runner', client: { start: { mutate: vi.fn().mockRejectedValue(conflict) } } }));
        const adapter = new RunnerRuntimeAdapter();
        const result = await adapter.invoke({ taskId: 'task-1', nangoProps: minimalNangoProps(), code: 'code', codeParams: {} });
        expect(result.isErr()).toBe(true);
        expect(result.isErr() && result.error).toBeInstanceOf(SyncConflictError);
    });

    it('returns a generic error for other runner failures', async () => {
        getRunnerMock.mockResolvedValue(Ok({ url: 'http://runner', client: { start: { mutate: vi.fn().mockRejectedValue(new Error('boom')) } } }));
        const adapter = new RunnerRuntimeAdapter();
        const result = await adapter.invoke({ taskId: 'task-1', nangoProps: minimalNangoProps(), code: 'code', codeParams: {} });
        expect(result.isErr()).toBe(true);
        expect(result.isErr() && result.error).not.toBeInstanceOf(SyncConflictError);
    });
});
