import {
    createInternalServiceToken,
    createRunnerDispatchToken,
    exportRunnerPublicKey,
    INTERNAL_SERVICE_AUDIENCE_JOBS,
    INTERNAL_SERVICE_AUDIENCE_PERSIST,
    INTERNAL_SERVICE_AUDIENCE_RUNNER,
    INTERNAL_SERVICE_AUDIENCE_SERVER,
    INTERNAL_SERVICE_NODE_TOKEN_EXPIRES_SECS,
    INTERNAL_SERVICE_TOKEN_DEFAULT_EXPIRES_SECS,
    INTERNAL_SERVICE_TOKEN_TTL_SECS,
    mint,
    nodeSubject,
    signerForService,
    taskScopesForScriptType,
    taskSubject
} from '@nangohq/internal-auth';

import { envs } from './env.js';

import type { NangoProps } from '@nangohq/types';

/**
 * Extra time on a lifecycle token so it is still valid when the runner starts.
 * Lambda uses the same five minutes as its maximum event age and drops a queued
 * invoke that waits longer. There is no refresh.
 */
export const TASK_TOKEN_DISPATCH_BUFFER_SECS = 5 * 60;

function taskExpiresInSecs(nangoProps?: Pick<NangoProps, 'lifecycle' | 'execMode'>): number {
    // An inline function's kill deadline only bounds its code, so its token keeps the default
    // lifetime to survive a queued dispatch. A Lambda lifecycle token lasts until the function
    // timeout: killAfterMs is earlier so the runner can still call the API while it shuts down,
    // and a call already in flight can run until AWS stops the process.
    if (nangoProps?.execMode === 'transform' || nangoProps?.lifecycle === undefined) {
        return INTERNAL_SERVICE_TOKEN_DEFAULT_EXPIRES_SECS;
    }
    return envs.LAMBDA_EXECUTION_TIMEOUT_SECS + TASK_TOKEN_DISPATCH_BUFFER_SECS;
}

function jobsSigner() {
    return signerForService('jobs', envs);
}

/**
 * Mint the legacy HMAC task token for putTask/heartbeat. Returns null when the signing key is unset.
 * `runnerAuth` mints the Ed25519 capability token when the jobs key is configured, and only calls this otherwise.
 */
export function mintTaskAuthToken(taskId: string, nangoProps: Pick<NangoProps, 'lifecycle' | 'execMode'>): string | null {
    return createInternalServiceToken({ taskId, expiresInSecs: taskExpiresInSecs(nangoProps) }, envs.NANGO_INTERNAL_AUTH_SIGNING_KEY);
}

const TASK_CAPABILITY_AUDIENCES = [INTERNAL_SERVICE_AUDIENCE_JOBS, INTERNAL_SERVICE_AUDIENCE_PERSIST, INTERNAL_SERVICE_AUDIENCE_SERVER] as const;

/**
 * Mint the runner credential once. With a jobs Ed25519 key, `taskAuthToken` and `internalAuthToken` are the
 * same capability token. Without one, the payload keeps `secretKey` and `internalAuthToken` stays the legacy
 * jobs token. `NANGO_INTERNAL_AUTH_OMIT_SECRET_KEY` removes `secretKey` and refuses to dispatch with neither.
 */
export async function runnerAuth(taskId: string, props: NangoProps): Promise<{ nangoProps: NangoProps; internalAuthToken: string | null }> {
    const signer = jobsSigner();
    if (envs.NANGO_INTERNAL_AUTH_OMIT_SECRET_KEY && !signer) {
        throw new Error('NANGO_INTERNAL_AUTH_OMIT_SECRET_KEY is true, but jobs has no Ed25519 key to mint a task capability token.');
    }
    if (!signer) {
        const { taskAuthToken: _stale, ...withoutToken } = props;
        return { nangoProps: props.taskAuthToken ? withoutToken : props, internalAuthToken: mintTaskAuthToken(taskId, props) };
    }
    const sessionId = props.agentSessionResult?.sessionId ?? props.storeAgentSessionResult?.sessionId;
    const token = await mint(signer, {
        sub: taskSubject(taskId),
        aud: TASK_CAPABILITY_AUDIENCES,
        ttlSecs: taskExpiresInSecs(props),
        res: {
            environmentId: props.environmentId,
            connectionId: props.nangoConnectionId,
            ...(props.syncId ? { syncId: props.syncId } : {}),
            ...(sessionId ? { sessionId } : {})
        },
        scopes: taskScopesForScriptType(props.scriptType)
    });
    const { secretKey: _secretKey, ...withoutSecret } = props;
    return {
        nangoProps: { ...(envs.NANGO_INTERNAL_AUTH_OMIT_SECRET_KEY ? withoutSecret : props), taskAuthToken: token },
        internalAuthToken: token
    };
}

/**
 * Mint a runner-audience token for jobs→runner dispatch. Bound to the task or node it may act on.
 * Uses the jobs Ed25519 key when configured, otherwise the legacy derived-Ed25519 dispatch token.
 */
export async function mintRunnerDispatchToken(
    args: { taskId: string; nangoProps?: Pick<NangoProps, 'lifecycle' | 'execMode'> } | { nodeId: string }
): Promise<string | null> {
    const signer = jobsSigner();
    if (signer) {
        const sub = 'nodeId' in args ? nodeSubject(args.nodeId) : taskSubject(args.taskId);
        return mint(signer, { sub, aud: INTERNAL_SERVICE_AUDIENCE_RUNNER, ttlSecs: INTERNAL_SERVICE_TOKEN_TTL_SECS });
    }
    if ('nodeId' in args) {
        return createRunnerDispatchToken({ op: 'node', nodeId: args.nodeId }, envs.NANGO_INTERNAL_AUTH_SIGNING_KEY);
    }
    return createRunnerDispatchToken({ taskId: args.taskId, expiresInSecs: taskExpiresInSecs(args.nangoProps) }, envs.NANGO_INTERNAL_AUTH_SIGNING_KEY);
}

/**
 * Env injected onto a runner process. Empty when no auth material is configured so node start stays
 * a no-op. Never includes a private key, the static token, or the HMAC signing key.
 */
export async function mintRunnerAuthEnv(nodeId: number): Promise<Record<string, string>> {
    const signer = jobsSigner();
    const nodeToken = signer
        ? await mint(signer, {
              sub: nodeSubject(String(nodeId)),
              aud: INTERNAL_SERVICE_AUDIENCE_JOBS,
              ttlSecs: INTERNAL_SERVICE_NODE_TOKEN_EXPIRES_SECS
          })
        : createInternalServiceToken(
              {
                  op: 'node',
                  nodeId: String(nodeId),
                  expiresInSecs: INTERNAL_SERVICE_NODE_TOKEN_EXPIRES_SECS
              },
              envs.NANGO_INTERNAL_AUTH_SIGNING_KEY
          );
    const legacyPublicKey = exportRunnerPublicKey(envs.NANGO_INTERNAL_AUTH_SIGNING_KEY);
    const jobsPublicKeys = envs.NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS ?? [];

    // Public keys alone are not a credential jobs can present. Leave the runner env empty so
    // REQUIRED is not turned on while jobs has nothing to mint.
    if (!nodeToken) {
        return {};
    }

    const env: Record<string, string> = {};
    if (nodeToken) {
        env['NANGO_INTERNAL_AUTH_RUNNER_NODE_TOKEN'] = nodeToken;
    }
    if (legacyPublicKey) {
        env['NANGO_INTERNAL_AUTH_RUNNER_PUBLIC_KEY'] = legacyPublicKey;
    }
    if (jobsPublicKeys.length > 0) {
        env['NANGO_INTERNAL_AUTH_JOBS_PUBLIC_KEYS'] = JSON.stringify(jobsPublicKeys);
    }
    env['NANGO_INTERNAL_AUTH_REQUIRED'] = envs.NANGO_INTERNAL_AUTH_REQUIRED ? 'true' : 'false';
    return env;
}

/**
 * REQUIRED jobs routes reject runners that have no credential. Refuse to start unless jobs can mint one,
 * whether or not a public-key list is configured.
 */
export function assertRunnerAuthMaterial({
    required = Boolean(envs.NANGO_INTERNAL_AUTH_REQUIRED),
    signingKey = envs.NANGO_INTERNAL_AUTH_SIGNING_KEY,
    privateKey = envs.NANGO_INTERNAL_AUTH_JOBS_PRIVATE_KEY,
    keyId = envs.NANGO_INTERNAL_AUTH_JOBS_KEY_ID
}: {
    required?: boolean;
    signingKey?: string | undefined;
    privateKey?: string | undefined;
    keyId?: string | undefined;
} = {}): void {
    if (!required) {
        return;
    }
    if (signingKey?.trim() || (privateKey?.trim() && keyId?.trim())) {
        return;
    }
    throw new Error('NANGO_INTERNAL_AUTH_REQUIRED is true, but jobs has no private key or HMAC signing key to mint runner credentials.');
}
