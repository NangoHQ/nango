import { makeAuditTarget as makeTarget } from '../../audit.js';
import { Audit, auditable, maybeAuditable } from './auditable.js';
import { callerSubject, credentialsReadTargets, skipUnlessCredentialsRead } from './credentialsRead.js';
import { bodyField, nonEmptyString, omitUndefined, stringArray } from './input.js';
import { accountApiKeyTarget, apiKeyTarget, environmentFromUuid, publicEnvApiKeyTarget } from './lookups.js';

import type { AuditTarget } from '@nangohq/audit';
import type {
    CreateAccountApiKey,
    CreateApiKey,
    DeleteAccountApiKey,
    DeleteApiKey,
    DeletePublicApiKey,
    GetPublicApiKey,
    ListAccountApiKeys,
    ListApiKeys,
    PatchApiKey,
    PatchPublicApiKey,
    PostPublicApiKey
} from '@nangohq/types';

export const auditApiKeyCreated = auditable<CreateApiKey>({
    policy: Audit.auditable({ resource: 'api_key', action: 'created', scope: 'environment' }),
    // Never read the secret from the response — only the id and display name identify the key.
    targetFromResponse: (response) => makeTarget('api_key', response.data.uuid, response.data.display_name),
    metadata: (req) => omitUndefined({ displayName: nonEmptyString(bodyField(req, 'display_name')) }),
    metadataFromResponse: (response) =>
        omitUndefined({ scopes: response.data.scopes, allowedIps: response.data.allowed_ips, expiresAt: response.data.expires_at ?? undefined })
});

export const auditPublicApiKeyCreated = auditable<PostPublicApiKey>({
    policy: Audit.auditable({ resource: 'api_key', action: 'created', scope: 'environment' }),
    environment: (req, locals) => environmentFromUuid(req.params.environmentUuid, locals),
    targetFromResponse: (response) => makeTarget('api_key', response.data.uuid, response.data.display_name),
    metadata: (req) => omitUndefined({ displayName: nonEmptyString(bodyField(req, 'display_name')) }),
    metadataFromResponse: (response) =>
        omitUndefined({ scopes: response.data.scopes, allowedIps: response.data.allowed_ips, expiresAt: response.data.expires_at ?? undefined })
});

export const auditAccountApiKeyCreated = auditable<CreateAccountApiKey>({
    policy: Audit.auditable({ resource: 'api_key', action: 'created', scope: 'account' }),
    targetFromResponse: (response) => makeTarget('api_key', response.data.uuid, response.data.display_name),
    metadata: (req) => omitUndefined({ displayName: nonEmptyString(bodyField(req, 'display_name')) }),
    // Scopes are chosen by the service/controller today and will be request-configurable later —
    // always record what was actually persisted.
    metadataFromResponse: (response) => omitUndefined({ scopes: response.data.scopes, allowedIps: response.data.allowed_ips })
});

export const auditApiKeyUpdated = auditable<PatchApiKey>({
    policy: Audit.auditable({ resource: 'api_key', action: 'updated', scope: 'environment' }),
    target: (req, locals) => apiKeyTarget(req.params.keyId, locals),
    metadata: (req) =>
        omitUndefined({
            displayName: nonEmptyString(bodyField(req, 'display_name')),
            scopes: stringArray(bodyField(req, 'scopes')),
            allowedIps: stringArray(bodyField(req, 'allowed_ips'))
        })
});

export const auditPublicApiKeyUpdated = auditable<PatchPublicApiKey>({
    policy: Audit.auditable({ resource: 'api_key', action: 'updated', scope: 'environment' }),
    environment: (req, locals) => environmentFromUuid(req.params.environmentUuid, locals),
    target: (req, locals) => publicEnvApiKeyTarget(req.params.keyUuid, req.params.environmentUuid, locals),
    metadata: (req) =>
        omitUndefined({
            displayName: nonEmptyString(bodyField(req, 'display_name')),
            scopes: stringArray(bodyField(req, 'scopes')),
            allowedIps: stringArray(bodyField(req, 'allowed_ips'))
        })
});

export const auditApiKeyDeleted = auditable<DeleteApiKey>({
    policy: Audit.auditable({ resource: 'api_key', action: 'deleted', scope: 'environment' }),
    target: (req, locals) => apiKeyTarget(req.params.keyId, locals)
});

export const auditPublicApiKeyDeleted = auditable<DeletePublicApiKey>({
    policy: Audit.auditable({ resource: 'api_key', action: 'deleted', scope: 'environment' }),
    environment: (req, locals) => environmentFromUuid(req.params.environmentUuid, locals),
    target: (req, locals) => publicEnvApiKeyTarget(req.params.keyUuid, req.params.environmentUuid, locals)
});

export const auditAccountApiKeyDeleted = auditable<DeleteAccountApiKey>({
    policy: Audit.auditable({ resource: 'api_key', action: 'deleted', scope: 'account' }),
    target: (req, locals) => accountApiKeyTarget(req.params.keyId, locals)
});

export const auditApiKeysCredentialsRead = maybeAuditable<ListApiKeys>({
    policy: Audit.auditable({ resource: 'api_key', action: 'credentials_read', scope: 'environment' }),
    skipWhen: skipUnlessCredentialsRead(),
    subject: callerSubject,
    atFinish: (req) => credentialsReadTargets('api_key', req)
});

export const auditPublicApiKeyCredentialsRead = auditable<GetPublicApiKey>({
    policy: Audit.auditable({ resource: 'api_key', action: 'credentials_read', scope: 'environment' }),
    environment: (req, locals) => environmentFromUuid(req.params.environmentUuid, locals),
    target: (req, locals) => publicEnvApiKeyTarget(req.params.keyUuid, req.params.environmentUuid, locals)
});

export const auditAccountApiKeysCredentialsRead = auditable<ListAccountApiKeys>({
    policy: Audit.auditable({ resource: 'api_key', action: 'credentials_read', scope: 'account' }),
    targetFromResponse: (response) => response.data.flatMap<AuditTarget>((key) => makeTarget('api_key', key.uuid, key.display_name) ?? [])
});
