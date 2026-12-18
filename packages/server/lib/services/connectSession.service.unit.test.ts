import { afterEach, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import * as keystore from '@nangohq/keystore';
import * as logs from '@nangohq/logs';
import { configService, ConnectionCreationCappedError, connectionService } from '@nangohq/shared';
import { Err, Ok } from '@nangohq/utils';

import { createConnectSession } from './connectSession.service.js';

import type { DBConnection, DBEnvironment, DBPlan, DBTeam, PrivateKey } from '@nangohq/types';
import type * as NangoUtils from '@nangohq/utils';

const flags = vi.hoisted(() => ({ hasPlan: true }));

vi.mock('@nangohq/utils', async (importOriginal) => {
    const actual = await importOriginal<typeof NangoUtils>();
    return {
        ...actual,
        get flagHasPlan() {
            return flags.hasPlan;
        }
    };
});

describe('createConnectSession', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        flags.hasPlan = true;
    });

    it('validates, inserts, creates a private key, and returns transport-neutral data', async () => {
        const expiresAt = new Date('2026-01-01T00:30:00.000Z');
        const { trx, insert } = mockTransaction();
        vi.spyOn(connectionService, 'enforceCreationCap').mockResolvedValue();
        vi.spyOn(configService, 'listProviderConfigs').mockResolvedValue([{ unique_key: 'github' }] as any);
        vi.spyOn(logs.logContextGetter, 'create').mockResolvedValue({ id: 'operation-id' } as any);
        const keySpy = vi.spyOn(keystore, 'createPrivateKey').mockResolvedValue(Ok(['session-token', privateKeyFixture(expiresAt)]));

        const result = await createConnectSession({
            account: accountFixture(),
            environment: environmentFixture(),
            plan: planFixture(),
            endUser: {
                endUserId: 'end-user-id',
                email: 'user@example.com',
                displayName: 'End User',
                tags: { Tier: 'enterprise' },
                organization: { organizationId: 'acme', displayName: 'Acme' }
            },
            tags: { custom: 'value' },
            allowedIntegrations: ['github'],
            integrationsConfigDefaults: { github: { connectionConfig: { subdomain: 'acme' } } },
            overrides: { github: {} },
            webhookUrlOverride: 'https://example.com/webhook'
        });

        expect(result.isOk()).toBe(true);
        if (result.isOk()) {
            expect(result.value).toStrictEqual({
                sessionId: 10,
                token: 'session-token',
                connectLink: expect.stringContaining('session-token'),
                expiresAt
            });
        }
        expect(insert).toHaveBeenCalledWith(
            expect.objectContaining({
                account_id: 1,
                environment_id: 42,
                operation_id: 'operation-id',
                allowed_integrations: ['github'],
                tags: {
                    end_user_id: 'end-user-id',
                    end_user_email: 'user@example.com',
                    end_user_display_name: 'End User',
                    organization_id: 'acme',
                    organization_display_name: 'Acme',
                    tier: 'enterprise',
                    custom: 'value'
                }
            })
        );
        expect(keySpy).toHaveBeenCalledWith(trx, {
            displayName: '',
            accountId: 1,
            environmentId: 42,
            entityType: 'connect_session',
            entityId: 10,
            ttlInMs: 30 * 60 * 1000
        });
    });

    it('returns all missing integration references before opening a transaction', async () => {
        vi.spyOn(configService, 'listProviderConfigs').mockResolvedValue([{ unique_key: 'github' }] as any);
        const transactionSpy = vi.spyOn(db.knex, 'transaction');

        const result = await createConnectSession({
            account: accountFixture(),
            environment: environmentFixture(),
            plan: null,
            endUser: null,
            tags: { team: 'platform' },
            allowedIntegrations: ['missing-one'],
            integrationsConfigDefaults: { 'missing-two': {} },
            overrides: { 'missing-three': {} }
        });

        expect(result.isErr()).toBe(true);
        if (result.isErr()) {
            expect(result.error).toMatchObject({
                code: 'integration_not_found',
                missingIntegrations: [
                    { integrationId: 'missing-one', source: 'allowedIntegrations', index: 0 },
                    { integrationId: 'missing-two', source: 'integrationsConfigDefaults' },
                    { integrationId: 'missing-three', source: 'overrides' }
                ]
            });
        }
        expect(transactionSpy).not.toHaveBeenCalled();
    });

    it('rejects preset connection config that is invalid for the provider', async () => {
        vi.spyOn(configService, 'listProviderConfigs').mockResolvedValue([{ unique_key: 'auth0', provider: 'auth0' }] as any);
        const transactionSpy = vi.spyOn(db.knex, 'transaction');

        const result = await createConnectSession({
            account: accountFixture(),
            environment: environmentFixture(),
            plan: null,
            endUser: null,
            tags: {},
            allowedIntegrations: ['auth0'],
            integrationsConfigDefaults: { auth0: { connectionConfig: { subdomain: 'Not Valid!' } } }
        });

        expect(result.isErr()).toBe(true);
        if (result.isErr()) {
            expect(result.error).toMatchObject({
                code: 'invalid_connection_config',
                message: 'Auth0 Domain has an invalid format'
            });
        }
        expect(transactionSpy).not.toHaveBeenCalled();
    });

    it('creates a preview session without enforcing the connection cap', async () => {
        const expiresAt = new Date('2026-01-01T00:30:00.000Z');
        mockTransaction();
        const capCheck = vi.spyOn(connectionService, 'enforceCreationCap').mockRejectedValue(new ConnectionCreationCappedError());
        vi.spyOn(logs.logContextGetter, 'create').mockResolvedValue({ id: 'operation-id' } as any);
        vi.spyOn(keystore, 'createPrivateKey').mockResolvedValue(Ok(['session-token', privateKeyFixture(expiresAt)]));

        const result = await createConnectSession({
            account: accountFixture(),
            environment: environmentFixture(),
            plan: planFixture(),
            isPreview: true,
            endUser: null,
            tags: { team: 'platform' }
        });

        expect(result.isOk()).toBe(true);
        expect(capCheck).not.toHaveBeenCalled();
    });

    it('enforces connection caps for normal sessions', async () => {
        vi.spyOn(connectionService, 'enforceCreationCap').mockRejectedValue(new ConnectionCreationCappedError());
        const transactionSpy = vi.spyOn(db.knex, 'transaction');

        const result = await createConnectSession({
            account: accountFixture(),
            environment: environmentFixture(),
            plan: planFixture(),
            endUser: null,
            tags: { team: 'platform' }
        });

        expect(result.isErr()).toBe(true);
        if (result.isErr()) {
            expect(result.error.code).toBe('resource_capped');
        }
        expect(transactionSpy).not.toHaveBeenCalled();
    });

    it('enforces the docs Connect override plan entitlement', async () => {
        vi.spyOn(connectionService, 'enforceCreationCap').mockResolvedValue();
        vi.spyOn(configService, 'listProviderConfigs').mockResolvedValue([{ unique_key: 'github' }] as any);

        const result = await createConnectSession({
            account: accountFixture(),
            environment: environmentFixture(),
            plan: planFixture({ can_override_docs_connect_url: false }),
            endUser: null,
            tags: { team: 'platform' },
            overrides: { github: { docs_connect: 'https://example.com/docs' } }
        });

        expect(result.isErr()).toBe(true);
        if (result.isErr()) {
            expect(result.error.code).toBe('docs_connect_override_forbidden');
        }
    });

    it('allows the docs Connect override when plans are disabled', async () => {
        flags.hasPlan = false;
        mockTransaction();
        vi.spyOn(configService, 'listProviderConfigs').mockResolvedValue([{ unique_key: 'github' }] as any);
        vi.spyOn(logs.logContextGetter, 'create').mockResolvedValue({ id: 'operation-id' } as any);
        vi.spyOn(keystore, 'createPrivateKey').mockResolvedValue(Ok(['session-token', privateKeyFixture(new Date())]));

        const result = await createConnectSession({
            account: accountFixture(),
            environment: environmentFixture(),
            plan: null,
            endUser: null,
            tags: { team: 'platform' },
            overrides: { github: { docs_connect: 'https://example.com/docs' } }
        });

        expect(result.isOk()).toBe(true);
    });

    describe('reconnect', () => {
        it('reauthorises the connection, keeping its end user and tags, without enforcing the connection cap', async () => {
            const { insert } = mockTransaction();
            const lookup = vi
                .spyOn(connectionService, 'checkIfConnectionExists')
                .mockResolvedValue(connectionFixture({ id: 7, end_user_id: 3, tags: { organization_id: 'acme' } }));
            const capCheck = vi.spyOn(connectionService, 'enforceCreationCap').mockRejectedValue(new ConnectionCreationCappedError());
            vi.spyOn(configService, 'listProviderConfigs').mockResolvedValue([{ unique_key: 'github' }] as any);
            vi.spyOn(logs.logContextGetter, 'create').mockResolvedValue({ id: 'operation-id' } as any);
            vi.spyOn(keystore, 'createPrivateKey').mockResolvedValue(Ok(['session-token', privateKeyFixture(new Date())]));

            const result = await createConnectSession({
                account: accountFixture(),
                environment: environmentFixture(),
                plan: planFixture(),
                endUser: null,
                reconnect: { connectionId: 'conn-1', integrationId: 'github' }
            });

            expect(result.isOk()).toBe(true);
            expect(lookup).toHaveBeenCalledWith(db.knex, { connectionId: 'conn-1', providerConfigKey: 'github', environmentId: 42 });
            expect(capCheck).not.toHaveBeenCalled();
            expect(insert).toHaveBeenCalledWith(
                expect.objectContaining({
                    connection_id: 7,
                    end_user_id: 3,
                    allowed_integrations: ['github'],
                    tags: { organization_id: 'acme' }
                })
            );
        });

        it('replaces the connection tags when given some', async () => {
            const { insert } = mockTransaction();
            vi.spyOn(connectionService, 'checkIfConnectionExists').mockResolvedValue(connectionFixture({ id: 7, tags: { organization_id: 'acme' } }));
            vi.spyOn(configService, 'listProviderConfigs').mockResolvedValue([{ unique_key: 'github' }] as any);
            vi.spyOn(logs.logContextGetter, 'create').mockResolvedValue({ id: 'operation-id' } as any);
            vi.spyOn(keystore, 'createPrivateKey').mockResolvedValue(Ok(['session-token', privateKeyFixture(new Date())]));

            await createConnectSession({
                account: accountFixture(),
                environment: environmentFixture(),
                plan: planFixture(),
                endUser: null,
                tags: { team: 'platform' },
                reconnect: { connectionId: 'conn-1', integrationId: 'github' }
            });

            expect(insert).toHaveBeenCalledWith(expect.objectContaining({ tags: { team: 'platform' } }));
        });

        it('fails when the connection does not exist', async () => {
            vi.spyOn(connectionService, 'checkIfConnectionExists').mockResolvedValue(null);
            const transactionSpy = vi.spyOn(db.knex, 'transaction');

            const result = await createConnectSession({
                account: accountFixture(),
                environment: environmentFixture(),
                plan: planFixture(),
                endUser: null,
                reconnect: { connectionId: 'conn-1', integrationId: 'github' }
            });

            expect(result.isErr()).toBe(true);
            if (result.isErr()) {
                expect(result.error.code).toBe('connection_not_found');
            }
            expect(transactionSpy).not.toHaveBeenCalled();
        });
    });

    it('aborts the transaction when private-key creation fails', async () => {
        let transactionRolledBack = false;
        mockTransaction({
            onError: () => {
                transactionRolledBack = true;
            }
        });
        vi.spyOn(logs.logContextGetter, 'create').mockResolvedValue({ id: 'operation-id' } as any);
        vi.spyOn(keystore, 'createPrivateKey').mockResolvedValue(Err(new Error('keystore failed')) as any);

        const result = await createConnectSession({
            account: accountFixture(),
            environment: environmentFixture(),
            plan: null,
            endUser: null,
            tags: { team: 'platform' }
        });

        expect(result.isErr()).toBe(true);
        if (result.isErr()) {
            expect(result.error.code).toBe('token_creation_failed');
        }
        expect(transactionRolledBack).toBe(true);
    });
});

function mockTransaction({ onError }: { onError?: (() => void) | undefined } = {}) {
    const returning = vi.fn().mockResolvedValue([
        {
            id: 10,
            end_user_id: null,
            account_id: 1,
            environment_id: 42,
            connection_id: null,
            operation_id: 'operation-id',
            created_at: new Date('2026-01-01T00:00:00.000Z'),
            updated_at: null,
            allowed_integrations: ['github'],
            integrations_config_defaults: null,
            overrides: null,
            webhook_url_override: null,
            end_user: null,
            tags: {}
        }
    ]);
    const into = vi.fn(() => ({ returning }));
    const insert = vi.fn(() => ({ into }));
    const trx = { insert };
    vi.spyOn(db.knex, 'transaction').mockImplementation(async (callback: any) => {
        try {
            return await callback(trx);
        } catch (err) {
            onError?.();
            throw err;
        }
    });
    return { trx, insert };
}

function accountFixture(): DBTeam {
    return { id: 1 } as DBTeam;
}

function environmentFixture(): DBEnvironment {
    return { id: 42 } as DBEnvironment;
}

function planFixture(overrides: Partial<DBPlan> = {}): DBPlan {
    return { connections_max: null, can_override_docs_connect_url: true, ...overrides } as DBPlan;
}

function connectionFixture(connection: Partial<DBConnection>): DBConnection {
    return { end_user_id: null, tags: {}, ...connection } as DBConnection;
}

function privateKeyFixture(expiresAt: Date): PrivateKey {
    return { id: 1, expiresAt } as PrivateKey;
}
