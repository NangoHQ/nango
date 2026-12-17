import crypto from 'crypto';

import { isAxiosError } from 'axios';

import {
    absoluteUrlFromRedirectRequestOptions,
    createRedirectValidator,
    getSafeHttpAgents,
    isOutboundUrlAllowed,
    resolvePolicyForServer
} from '@nangohq/egress';
import { getRedis } from '@nangohq/kvstore';
import { createMeteringTransport } from '@nangohq/shared';
import { axiosInstance as axios, Err, getLogger, networkError, Ok, redactHeaders, retryFlexible, stringifyStable, userAgent } from '@nangohq/utils';

import { CircuitBreakerPassThrough, CircuitBreakerRedis } from './circuitBreaker.js';
import { envs } from './envs.js';

import type { CircuitBreaker } from './circuitBreaker.js';
import type { OutboundUrlPolicy } from '@nangohq/egress';
import type { LogContext } from '@nangohq/logs';
import type { MeteredBytes } from '@nangohq/shared';
import type { DBAPISecret, DBExternalWebhook, MessageHTTPResponse, MessageRow, WebhookTypes } from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { AxiosError, AxiosResponse } from 'axios';

const logger = getLogger('webhooks.utils');

export const RETRY_ATTEMPTS = envs.NANGO_WEBHOOK_RETRY_ATTEMPTS;

export type WebhookAgents = ReturnType<typeof getSafeHttpAgents>;

export interface WebhookOutbound {
    policy: OutboundUrlPolicy;
    agents: WebhookAgents;
    validateRedirect: (options: Record<string, unknown>) => void;
}

/** Build a {@link WebhookOutbound} from a policy and its agents, wiring the redirect validator to the policy. */
export function createWebhookOutbound({ policy, agents }: { policy: OutboundUrlPolicy; agents: WebhookAgents }): WebhookOutbound {
    const redirectValidator = createRedirectValidator(policy);
    return {
        policy,
        agents,
        // Validate each redirect target (scheme + hostname denylist) before follow-redirects follows it.
        validateRedirect: (options) => {
            const absolute = absoluteUrlFromRedirectRequestOptions(options);
            if (absolute) {
                redirectValidator(absolute);
            }
        }
    };
}

let defaultWebhookOutbound: WebhookOutbound | undefined;

function getDefaultWebhookOutbound(): WebhookOutbound {
    if (!defaultWebhookOutbound) {
        const policy = resolvePolicyForServer({
            proxyBaseUrlOverrideDenylist: envs.NANGO_PROXY_BASE_URL_OVERRIDE_DENYLIST,
            outboundUrlPolicy: envs.NANGO_OUTBOUND_URL_POLICY
        });
        defaultWebhookOutbound = createWebhookOutbound({ policy, agents: getSafeHttpAgents(policy) });
    }
    return defaultWebhookOutbound;
}

/** Set by Nango on forwards whose provider signature was not verified, so a caller must never be able to supply it. */
export const UNVERIFIED_WEBHOOK_HEADER = 'X-Nango-Webhook-Unverified';

/**
 * Replay protection headers. The id is unique per event and stays the same across retries and URLs, so receivers can dedupe.
 * The signature timestamp and signature are set on every attempt. The signature covers `{id}.{timestamp}.{body}`.
 * The timestamp is when the attempt was signed, not when the event happened, so receivers must not use it to order events.
 * Nango-prefixed so they never collide with the Standard Webhooks headers (`webhook-id`, ...) some providers send on forwards.
 */
export const WEBHOOK_ID_HEADER = 'X-Nango-Webhook-Id';
export const WEBHOOK_SIGNATURE_TIMESTAMP_HEADER = 'X-Nango-Webhook-Signature-Timestamp';
export const WEBHOOK_SIGNATURE_HEADER = 'X-Nango-Webhook-Signature';

export const NON_FORWARDABLE_HEADERS = [
    'host',
    'authorization',
    'connection',
    'keep-alive',
    'content-length',
    'content-type', // we're sending json so don't want this overwritten
    'content-encoding',
    'cookie',
    'set-cookie',
    'referer',
    'user-agent',
    'sec-',
    'proxy-',
    'www-authenticate',
    'server',
    UNVERIFIED_WEBHOOK_HEADER.toLowerCase(),
    'x-nango-webhook-secret',
    WEBHOOK_ID_HEADER.toLowerCase(),
    WEBHOOK_SIGNATURE_TIMESTAMP_HEADER.toLowerCase(),
    WEBHOOK_SIGNATURE_HEADER.toLowerCase()
];

async function createCircuitBreaker(id: string): Promise<CircuitBreaker> {
    if (envs.NANGO_REDIS_URL) {
        const redis = await getRedis(envs.NANGO_REDIS_URL);
        return new CircuitBreakerRedis({
            id,
            redis,
            options: {
                failureThreshold: envs.NANGO_WEBHOOK_CIRCUIT_BREAKER_FAILURE_THRESHOLD,
                windowSecs: envs.NANGO_WEBHOOK_CIRCUIT_BREAKER_WINDOW_SECS,
                cooldownDurationSecs: envs.NANGO_WEBHOOK_CIRCUIT_BREAKER_COOLDOWN_DURATION_SECS,
                autoResetSecs: envs.NANGO_WEBHOOK_CIRCUIT_BREAKER_AUTO_RESET_SECS
            }
        });
    }
    return new CircuitBreakerPassThrough();
}

const circuitBreaker = await createCircuitBreaker('webhooks');
// Separate from the breaker of deliver, so a URL failing on one path does not stop the other.
const singleAttemptCircuitBreaker = await createCircuitBreaker('webhooks_single_attempt');

function formatLogResponse(response: AxiosResponse): MessageHTTPResponse {
    return {
        code: response.status,
        headers: redactHeaders({ headers: response.headers })
    };
}

export const retry = (logCtx?: LogContext | null, error?: AxiosError, attemptNumber: number = 0): boolean => {
    if (error?.response && (error?.response?.status < 200 || error?.response?.status >= 300)) {
        void logCtx?.warn(`HTTP Status error, retrying with exponential backoffs for ${attemptNumber} out of ${RETRY_ATTEMPTS} times`);
        return true;
    } else if (error && !error.response) {
        void logCtx?.warn(
            `Error "${error.code ? error.code : 'unknown'}", retrying with exponential backoffs for ${attemptNumber} out of ${RETRY_ATTEMPTS} times`
        );
        return true;
    }

    return false;
};

/**
 * This version of generating a signature is vulnerable to length-extension attacks
 */
export const getSignatureHeaderUnsafe = (secret: string, payload: string): string => {
    const combinedSignature = `${secret}${payload}`;
    const createdHash = crypto.createHash('sha256').update(combinedSignature).digest('hex');

    return createdHash;
};

/**
 * This version of generating a signature uses an HMAC to make it safe from length-extension attacks.
 */
export const getHmacSignatureHeader = (secret: string, payload: string): string => {
    const createdHash = crypto.createHmac('sha256', secret).update(payload).digest('hex');

    return createdHash;
};

/**
 * Signs `{id}.{timestamp}.{body}` for {@link WEBHOOK_SIGNATURE_HEADER}.
 * Returns `v1,<base64 HMAC-SHA256>`, where `v1` names the signing scheme.
 * Today the header carries exactly one signature. The scheme allows several, separated by spaces,
 * so Nango could later sign with both the old and new key during a key rotation.
 */
export const getWebhookSignature = ({ secret, id, timestamp, body }: { secret: string; id: string; timestamp: number; body: string }): string => {
    const hmac = crypto.createHmac('sha256', secret).update(`${id}.${timestamp}.${body}`).digest('base64');
    return `v1,${hmac}`;
};

export const filterHeaders = (headers: Record<string, string>): Record<string, string> => {
    const filteredHeaders: Record<string, string> = {};

    for (const [key, value] of Object.entries(headers)) {
        if (NON_FORWARDABLE_HEADERS.some((header) => key.toLowerCase().startsWith(header))) {
            continue;
        }

        filteredHeaders[key] = value;
    }

    return filteredHeaders;
};

export const shouldSend = ({
    webhookSettings,
    success,
    type
}: {
    webhookSettings: DBExternalWebhook;
    success: boolean;
    type: 'auth_creation' | 'auth_refresh' | 'auth_override' | 'auth_deletion' | 'sync' | 'forward' | 'async_action';
}): boolean => {
    const hasAnyWebhook = Boolean(webhookSettings.primary_url || webhookSettings.secondary_url);

    if (type === 'forward') {
        return hasAnyWebhook;
    }

    if (!hasAnyWebhook) {
        return false;
    }

    if (type === 'auth_creation' && !webhookSettings.on_auth_creation) {
        return false;
    }

    if (type === 'auth_refresh' && !webhookSettings.on_auth_refresh_error) {
        return false;
    }

    if (type === 'auth_deletion' && !webhookSettings.on_connection_deletion) {
        return false;
    }

    if (type === 'sync' && !success && !webhookSettings.on_sync_error) {
        return false;
    }

    if (type === 'async_action' && !webhookSettings.on_async_action_completion) {
        return false;
    }

    return true;
};

/**
 * Overrides the environment webhook URL with the connection's webhook URL override if set.
 * The environment secondary URL is dropped so the connection's webhooks are not also delivered to the
 * shared endpoint.
 */
export function resolveWebhookSettings(webhookSettings: DBExternalWebhook, webhookUrlOverride: string | null | undefined): DBExternalWebhook {
    const primary = webhookUrlOverride;
    if (typeof primary !== 'string' || primary.trim() === '') {
        return webhookSettings;
    }

    return {
        ...webhookSettings,
        primary_url: primary,
        secondary_url: null
    };
}

export const deliver = async ({
    webhooks,
    body,
    webhookType,
    logCtx,
    secret,
    endingMessage = '',
    incomingHeaders,
    extraHeaders,
    onBytes,
    outbound = getDefaultWebhookOutbound()
}: {
    webhooks: { url: string; type: string }[];
    body: unknown;
    webhookType: WebhookTypes;
    secret: DBAPISecret['secret'];
    logCtx?: LogContext | undefined;
    endingMessage?: string;
    incomingHeaders?: Record<string, string>;
    /** Nango's own headers, applied over the forwarded incoming ones. */
    extraHeaders?: Record<string, string> | undefined;
    onBytes?: (bytes: MeteredBytes) => void;
    outbound?: WebhookOutbound;
}): Promise<Result<void>> => {
    let success = true;
    // One id per event: identical across retries and across primary/secondary URLs, so receivers can dedupe.
    const webhookId = toWebhookId(crypto.randomUUID());

    for (const webhook of webhooks) {
        const { url, type } = webhook;

        if (!isOutboundUrlAllowed(url, outbound.policy)) {
            void logCtx?.warn(`Skipping webhook delivery to denied URL (${type})`);
            continue;
        }

        const filteredHeaders = { ...filterHeaders(incomingHeaders || {}), ...extraHeaders };

        // We manually stringify the body to ensure that the order of the keys is consistent
        // and that axios won't modify the payload in any way.
        const bodyString = stringifyStable(body);
        if (bodyString.isErr()) {
            return Err(new Error('Failed to stringify webhook body', { cause: bodyString.error }));
        }

        const headers = buildHeaders({ filteredHeaders, secret, bodyString: bodyString.value, webhookId });

        try {
            await retryFlexible(
                async () => {
                    const result = await circuitBreaker.execute(url, () =>
                        sendAttempt({
                            url,
                            type,
                            webhookId,
                            secret,
                            body,
                            bodyString: bodyString.value,
                            headers,
                            filteredHeaders,
                            webhookType,
                            endingMessage,
                            logCtx,
                            onBytes,
                            outbound
                        })
                    );

                    if (result.isErr()) {
                        throw result.error;
                    }
                    return result.value;
                },
                {
                    max: RETRY_ATTEMPTS,
                    maxWaitMs: envs.NANGO_WEBHOOK_MAX_RETRY_WAIT_MS,
                    onError: ({ err, nextWait, max, attempt }) => {
                        const retry = shouldRetry(err);
                        if (retry.retry) {
                            void logCtx?.warn(`Retrying HTTP call (reason: ${retry.reason}). Waiting for ${nextWait}ms [${attempt}/${max}]`);
                        } else {
                            void logCtx?.warn(`Skipping retry HTTP call (reason: ${retry.reason}) [${attempt}/${max}]`);
                        }

                        return retry;
                    }
                }
            );
        } catch {
            // error should already be logged in retry()
            success = false;
        }
    }

    return success ? Ok(undefined) : Err(new Error('Failed to send webhooks'));
};

function buildHeaders({
    filteredHeaders,
    secret,
    bodyString,
    webhookId
}: {
    filteredHeaders: Record<string, string>;
    secret: DBAPISecret['secret'];
    bodyString: string;
    webhookId: string;
}): Record<string, string> {
    return {
        ...filteredHeaders,
        'X-Nango-Signature': getSignatureHeaderUnsafe(secret, bodyString),
        'X-Nango-Hmac-Sha256': getHmacSignatureHeader(secret, bodyString),
        [WEBHOOK_ID_HEADER]: webhookId,
        'content-type': 'application/json',
        'user-agent': userAgent
    };
}

interface AttemptParams {
    url: string;
    type: string;
    webhookId: string;
    secret: DBAPISecret['secret'];
    body: unknown;
    bodyString: string;
    headers: Record<string, string>;
    filteredHeaders: Record<string, string>;
    webhookType: WebhookTypes;
    endingMessage?: string;
    logCtx?: LogContext | undefined;
    onBytes?: ((bytes: MeteredBytes) => void) | undefined;
    outbound: WebhookOutbound;
}

async function sendAttempt({
    url,
    type,
    webhookId,
    secret,
    body,
    bodyString,
    headers,
    filteredHeaders,
    webhookType,
    endingMessage = '',
    logCtx,
    onBytes,
    outbound
}: AttemptParams): Promise<Result<AxiosResponse>> {
    const createdAt = new Date();
    // Signed per attempt, so a delayed retry doesn't arrive looking stale.
    const timestamp = Math.floor(createdAt.getTime() / 1000);
    const attemptHeaders = {
        ...headers,
        [WEBHOOK_SIGNATURE_TIMESTAMP_HEADER]: String(timestamp),
        [WEBHOOK_SIGNATURE_HEADER]: getWebhookSignature({ secret, id: webhookId, timestamp, body: bodyString })
    };
    // Logged per attempt so a receiver's stale-signature rejection can be matched to the attempt's signature timestamp.
    const logRequest: MessageRow['request'] = {
        method: 'POST',
        url,
        headers: redactHeaders({
            headers: { ...filteredHeaders, [WEBHOOK_ID_HEADER]: webhookId, [WEBHOOK_SIGNATURE_TIMESTAMP_HEADER]: String(timestamp) }
        }),
        body
    };
    const attemptBytes: MeteredBytes = { sent: 0, received: 0 };
    const transport = createMeteringTransport({
        onBytes: (hop) => {
            attemptBytes.sent += hop.sent;
            attemptBytes.received += hop.received;
        },
        beforeRedirect: outbound.validateRedirect,
        maxRedirects: outbound.policy.maxRedirects
    });
    try {
        const res = await axios.post(url, bodyString, {
            headers: attemptHeaders,
            timeout: envs.NANGO_WEBHOOK_TIMEOUT_MS,
            transport,
            httpAgent: outbound.agents.httpAgent,
            httpsAgent: outbound.agents.httpsAgent,
            maxRedirects: outbound.policy.maxRedirects
        });

        void logCtx?.http(`POST ${url}`, { request: logRequest, response: formatLogResponse(res), context: 'webhook', createdAt });
        if (res.status >= 200 && res.status < 300) {
            void logCtx?.info(`Webhook "${webhookType}" sent successfully (${type} URL) ${endingMessage ? ` ${endingMessage}` : ''}`);
            return Ok(res);
        } else {
            void logCtx?.warn(
                `Webhook "${webhookType}" sent successfully (${type} URL) but received a "${res.status}" response code${endingMessage ? ` ${endingMessage}` : ''}. Please send a 2xx on successful receipt.`
            );
            return Err(`non_2xx_status_${res.status}`);
        }
    } catch (err) {
        if (isAxiosError(err)) {
            void logCtx?.http(`POST ${logRequest.url}`, {
                response: err.response ? formatLogResponse(err.response) : undefined,
                request: logRequest,
                context: 'webhook',
                error: !err.response ? err : null,
                level: 'error',
                createdAt
            });
            return Err(err);
        } else {
            void logCtx?.http(`POST ${logRequest?.url}`, {
                request: logRequest,
                response: undefined,
                context: 'webhook',
                error: err,
                level: 'error',
                createdAt
            });
            return Err(new Error('unknown_error', { cause: err }));
        }
    } finally {
        try {
            onBytes?.(attemptBytes);
        } catch (err) {
            logger.error('onBytes callback failed', err);
        }
    }
}

export const toWebhookId = (eventUuid: string): string => `ngo_${eventUuid}`;

/**
 * Sends one request to one URL, without the retries of {@link deliver}. The caller owns the retry schedule
 * and the event id, which must be the same on every attempt.
 */
export const deliverOnce = async ({
    url,
    type,
    eventUuid,
    body,
    webhookType,
    secret,
    logCtx,
    outbound = getDefaultWebhookOutbound()
}: {
    url: string;
    type: string;
    eventUuid: string;
    body: unknown;
    webhookType: WebhookTypes;
    secret: DBAPISecret['secret'];
    logCtx?: LogContext | undefined;
    outbound?: WebhookOutbound;
}): Promise<{ success: boolean; statusCode: number | null }> => {
    if (!isOutboundUrlAllowed(url, outbound.policy)) {
        void logCtx?.warn(`Skipping webhook delivery to denied URL (${type})`);
        return { success: false, statusCode: null };
    }

    const bodyString = stringifyStable(body);
    if (bodyString.isErr()) {
        void logCtx?.error('Failed to stringify webhook body', { error: bodyString.error });
        return { success: false, statusCode: null };
    }

    const webhookId = toWebhookId(eventUuid);
    const result = await singleAttemptCircuitBreaker.execute(url, () =>
        sendAttempt({
            url,
            type,
            webhookId,
            secret,
            body,
            bodyString: bodyString.value,
            headers: buildHeaders({ filteredHeaders: {}, secret, bodyString: bodyString.value, webhookId }),
            filteredHeaders: {},
            webhookType,
            logCtx,
            outbound
        })
    );

    if (result.isOk()) {
        return { success: true, statusCode: result.value.status };
    }
    if (!isAxiosError(result.error)) {
        void logCtx?.warn(`Webhook "${webhookType}" not sent (${type} URL), reason: ${shouldRetry(result.error).reason}`);
        return { success: false, statusCode: null };
    }
    return { success: false, statusCode: result.error.response?.status ?? null };
};

export function shouldRetry(err: unknown): { retry: boolean; reason: string } {
    if (!isAxiosError(err)) {
        let reason = 'unknown_error';
        if (err instanceof Error && err.message.startsWith('circuit_breaker')) {
            reason = 'circuit_breaker_open';
        }
        return { retry: false, reason };
    }

    if (err.code && networkError.includes(err.code)) {
        return { retry: true, reason: 'network_error' };
    }

    if (!err.response) {
        return { retry: false, reason: 'invalid_response' };
    }
    const status = err.response?.status || 0;

    if (status >= 300 && status < 500) {
        return { retry: false, reason: `status_code_${status}` };
    }

    return { retry: true, reason: `status_code_${status}` };
}
