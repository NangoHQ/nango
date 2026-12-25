import type { AsyncActionResponse } from '../action/api.js';
import type { ErrorPayload, SyncErrorPayload } from '../api.js';
import type { AuthModeType, AuthOperationType } from '../auth/api.js';
import type { CheckpointRange } from '../checkpoint/types.js';
import type { SyncResult } from '../sync/index.js';

export type WebhookTypes = 'sync' | 'auth' | 'forward' | 'async_action';

export interface NangoWebhookBase {
    from: string;
    type: WebhookTypes;
}
export type NangoWebhookBody = NangoSyncWebhookBody | NangoAuthWebhookBody;

// -----
// Sync
// -----
export interface NangoSyncWebhookBodyBase extends NangoWebhookBase {
    type: 'sync';
    connectionId: string;
    providerConfigKey: string;
    syncName: string;
    syncVariant: string;
    model: string;
    checkpoints?: CheckpointRange | undefined;
    /** @deprecated **/
    syncType: 'INCREMENTAL' | 'INITIAL' | 'WEBHOOK';
}

export interface NangoSyncWebhookBodySuccess extends NangoSyncWebhookBodyBase {
    success: true;
    modifiedAfter: string;
    responseResults: SyncResult;
    /**
     * @deprecated legacy, use modifiedAfter instead
     */
    queryTimeStamp: string | null;
}

export interface NangoSyncWebhookBodyError extends NangoSyncWebhookBodyBase {
    success: false;
    error: SyncErrorPayload;
    startedAt: string;
    failedAt: string;
}
export type NangoSyncWebhookBody = NangoSyncWebhookBodySuccess | NangoSyncWebhookBodyError;

// -----
// Auth
// -----
export interface NangoAuthWebhookBodyBase extends NangoWebhookBase {
    type: 'auth';
    connectionId: string;
    /** 'unknown' when the connection's integration could no longer be resolved (e.g. it was deleted). */
    authMode: AuthModeType | 'unknown';
    providerConfigKey: string;
    provider: string;
    environment: string;
    operation: AuthOperationType;
    /** When the connection was created or deleted, the same on every retry. Only set on webhooks that are retried. */
    occurredAt?: string | undefined;
    tags?: Record<string, string> | undefined;
    /**
     * Only presents if the connection happened with a session token
     */
    endUser?: { endUserId: string; organizationId?: string | undefined; endUserEmail?: string | undefined | null; tags: Record<string, string> } | undefined;
}

export interface NangoAuthWebhookBodySuccess extends NangoAuthWebhookBodyBase {
    success: true;
    type: 'auth';
}

export interface NangoAuthWebhookBodyError extends NangoAuthWebhookBodyBase {
    success: false;
    error: ErrorPayload;
    type: 'auth';
}

export type NangoAuthWebhookBody = NangoAuthWebhookBodySuccess | NangoAuthWebhookBodyError;

// -----
// Forward
// -----
export interface NangoForwardWebhookBody extends NangoWebhookBase {
    type: 'forward';
    connectionId?: string;
    providerConfigKey: string;
    payload: unknown;
    /**
     * Only present when Nango could not verify the webhook came from the provider
     */
    unverified?: true;
}

// -----
// Async action
//
export interface NangoAsyncActionWebhookBody extends NangoWebhookBase {
    type: 'async_action';
    connectionId: string;
    providerConfigKey: string;
    payload: AsyncActionResponse;
}
