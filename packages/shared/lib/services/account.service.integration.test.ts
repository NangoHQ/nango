import { v4 as uuid } from 'uuid';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';
import { Err, metrics } from '@nangohq/utils';

import { envs } from '../env.js';
import { createAccount as createTestAccount } from '../seeders/account.seeder.js';
import { seedAccountEnvAndUser } from '../seeders/global.seeder.js';
import { productTracking } from '../utils/productTracking.js';
import accountService from './account.service.js';
import customerKeyService from './customerKey.service.js';
import environmentService, { CreateEnvironmentError, defaultEnvironments } from './environment.service.js';
import * as plans from './plans/plans.js';
import { createSandboxApiKeyToken, decryptSandboxSigningSecret } from './sandbox-api-key.js';
import secretService from './secret.service.js';
import userService from './user.service.js';

import type { DBCustomerKey, DBTeam, DBUser, GlobalRole } from '@nangohq/types';

describe('Account service', () => {
    beforeAll(async () => {
        await multipleMigrations();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    async function createAccountWithUser({
        email,
        role = 'administrator',
        suspended = false
    }: {
        email: string;
        role?: GlobalRole;
        suspended?: boolean;
    }): Promise<{ account: DBTeam; user: DBUser }> {
        const account = await createTestAccount();
        const user = await userService.createUser({
            email,
            name: email,
            account_id: account.id,
            email_verified: true,
            role
        });

        if (!user) {
            throw new Error('Failed to create test user');
        }

        if (suspended) {
            const updated = await userService.update({ id: user.id, suspended: true, suspended_at: new Date() });
            if (!updated) {
                throw new Error('Failed to suspend test user');
            }
            return { account, user: updated };
        }

        return { account, user };
    }

    async function createPlan(accountId: number, name: 'free' | 'growth-v2') {
        const result = await plans.createPlan(db.knex, { account_id: accountId, name });
        return result.unwrap();
    }

    async function addUser({ email, accountId, role = 'development_full_access' }: { email: string; accountId: number; role?: GlobalRole }): Promise<DBUser> {
        const user = await userService.createUser({
            email,
            name: email,
            account_id: accountId,
            email_verified: true,
            role
        });

        if (!user) {
            throw new Error('Failed to create test user');
        }

        return user;
    }

    describe('findAccountWithSameDomain', () => {
        it('does not suggest accounts for a free email domain', async () => {
            const current = await createAccountWithUser({ email: `${uuid()}@gmail.com` });
            await createAccountWithUser({ email: `${uuid()}@gmail.com` });

            await expect(accountService.findAccountWithSameDomain({ email: current.user.email, currentAccountId: current.account.id })).resolves.toBeNull();
        });

        it('suggests the only eligible account with a matching custom domain', async () => {
            const domain = `${uuid()}.example.com`;
            const current = await createAccountWithUser({ email: `new@${domain}` });
            const candidate = await createAccountWithUser({ email: `admin@${domain}` });
            await createPlan(candidate.account.id, 'free');

            await expect(accountService.findAccountWithSameDomain({ email: current.user.email, currentAccountId: current.account.id })).resolves.toEqual({
                id: candidate.account.id,
                name: candidate.account.name
            });
        });

        it('prefers a paid matching account over a free account', async () => {
            const domain = `${uuid()}.example.com`;
            const current = await createAccountWithUser({ email: `new@${domain}` });
            const freeCandidate = await createAccountWithUser({ email: `free@${domain}` });
            const paidCandidate = await createAccountWithUser({ email: `paid@${domain}` });
            await createPlan(freeCandidate.account.id, 'free');
            await createPlan(paidCandidate.account.id, 'growth-v2');

            await expect(accountService.findAccountWithSameDomain({ email: current.user.email, currentAccountId: current.account.id })).resolves.toEqual({
                id: paidCandidate.account.id,
                name: paidCandidate.account.name
            });
        });

        it('uses active member count to rank matching accounts with the same plan', async () => {
            const domain = `${uuid()}.example.com`;
            const current = await createAccountWithUser({ email: `new@${domain}` });
            const smallerCandidate = await createAccountWithUser({ email: `small@${domain}` });
            const largerCandidate = await createAccountWithUser({ email: `large@${domain}` });
            await createPlan(smallerCandidate.account.id, 'free');
            await createPlan(largerCandidate.account.id, 'free');
            const additionalMember = await userService.createUser({
                email: `${uuid()}@another.example.com`,
                name: 'Additional member',
                account_id: largerCandidate.account.id,
                email_verified: true,
                role: 'development_full_access'
            });
            expect(additionalMember).not.toBeNull();

            await expect(accountService.findAccountWithSameDomain({ email: current.user.email, currentAccountId: current.account.id })).resolves.toEqual({
                id: largerCandidate.account.id,
                name: largerCandidate.account.name
            });
        });

        it('excludes the current account, suspended matching users, and accounts without an active administrator', async () => {
            const domain = `${uuid()}.example.com`;
            const current = await createAccountWithUser({ email: `new@${domain}` });
            const suspendedCandidate = await createAccountWithUser({ email: `suspended@${domain}`, suspended: true });
            const noAdministrator = await createAccountWithUser({ email: `member@${domain}`, role: 'development_full_access' });
            await createPlan(suspendedCandidate.account.id, 'growth-v2');
            await createPlan(noAdministrator.account.id, 'growth-v2');

            await expect(accountService.findAccountWithSameDomain({ email: current.user.email, currentAccountId: current.account.id })).resolves.toBeNull();
        });

        it('prefers the account with more users on the domain over a bigger paid account with a single one', async () => {
            const domain = `${uuid()}.example.com`;
            const current = await createAccountWithUser({ email: `new@${domain}` });
            const strayCandidate = await createAccountWithUser({ email: `contractor@${domain}` });
            const realCandidate = await createAccountWithUser({ email: `admin@${domain}` });
            await createPlan(strayCandidate.account.id, 'growth-v2');
            await createPlan(realCandidate.account.id, 'free');

            await addUser({ email: `second@${domain}`, accountId: realCandidate.account.id });

            // The stray candidate is paid and has more active members, but only one user on the domain.
            await addUser({ email: `${uuid()}@another.example.com`, accountId: strayCandidate.account.id });
            await addUser({ email: `${uuid()}@another.example.com`, accountId: strayCandidate.account.id });

            await expect(accountService.findAccountWithSameDomain({ email: current.user.email, currentAccountId: current.account.id })).resolves.toEqual({
                id: realCandidate.account.id,
                name: realCandidate.account.name
            });
        });

        it('excludes accounts without an active administrator on the matching domain', async () => {
            const domain = `${uuid()}.example.com`;
            const current = await createAccountWithUser({ email: `new@${domain}` });
            const candidate = await createAccountWithUser({ email: `admin@${uuid()}.another.example.com` });
            await createPlan(candidate.account.id, 'growth-v2');
            await addUser({ email: `contractor@${domain}`, accountId: candidate.account.id });

            await expect(accountService.findAccountWithSameDomain({ email: current.user.email, currentAccountId: current.account.id })).resolves.toBeNull();
        });
    });

    it('should create an account with default environments and a free plan', async () => {
        const accountName = uuid();
        const account = await accountService.createAccount({ name: accountName });
        expect(account).toBeDefined();
        expect(account!.name).toBe(`${accountName}'s Team`);

        const environments = await environmentService.getEnvironmentsByAccountId(account!.id);
        expect(environments.unwrap()).toHaveLength(defaultEnvironments.length);

        const plan = await db.knex.select('*').from('plans').where({ account_id: account!.id }).first();
        expect(plan).toBeDefined();
        expect(plan.name).toBe('free');
    });

    it('should rollback the transaction if creating the plan fails', async () => {
        vi.spyOn(plans, 'createPlan').mockRejectedValueOnce(new Error('PLAN_CREATION_FAILED'));

        const accountName = uuid();
        const teamName = `${accountName}'s Team`;

        await expect(accountService.createAccount({ name: accountName })).rejects.toThrow('PLAN_CREATION_FAILED');

        const account = await db.knex.select('*').from('_nango_accounts').where({ name: teamName }).first();
        expect(account).toBeUndefined();
    });

    it('tracks a signup account', async () => {
        const track = vi.spyOn(productTracking, 'track');

        const account = await accountService.createAccount({ name: uuid() });

        expect(track).toHaveBeenCalledWith({ name: 'auth:account_create', team: account });
    });

    it('attaches the same first source to the account and its single signup event', async () => {
        const track = vi.spyOn(productTracking, 'track');
        const group = vi.spyOn(productTracking, 'identifyAccountGroup');
        const acquisition = { acquisition_utm_source: 'facebook', acquisition_landing_path: '/' };

        const account = await accountService.createAccount({ name: uuid(), acquisition });

        expect(track.mock.calls.filter(([event]) => event.name === 'auth:account_create')).toHaveLength(1);
        expect(track).toHaveBeenCalledWith({ name: 'auth:account_create', team: account, eventProperties: acquisition });
        expect(account).not.toBeNull();
        expect(group).toHaveBeenCalledWith(account?.id, acquisition);
    });

    it('does not attach acquisition when an account is not a signup', async () => {
        const track = vi.spyOn(productTracking, 'track');
        const group = vi.spyOn(productTracking, 'identifyAccountGroup');

        await accountService.createAccount({ name: uuid(), isSignup: false, acquisition: { acquisition_utm_source: 'facebook' } });

        expect(track).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'auth:account_create' }));
        expect(group).not.toHaveBeenCalled();
    });

    it('does not track an account that is not a signup', async () => {
        const track = vi.spyOn(productTracking, 'track');

        await accountService.createAccount({ name: uuid(), isSignup: false });

        expect(track).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'auth:account_create' }));
    });

    it('does not track a rolled-back account', async () => {
        vi.spyOn(plans, 'createPlan').mockRejectedValueOnce(new Error('PLAN_CREATION_FAILED'));
        const track = vi.spyOn(productTracking, 'track');

        await expect(accountService.createAccount({ name: uuid() })).rejects.toThrow('PLAN_CREATION_FAILED');

        expect(track).not.toHaveBeenCalledWith(expect.objectContaining({ name: 'auth:account_create' }));
    });

    it('should rollback the transaction if creating a default environment fails', async () => {
        vi.spyOn(environmentService, 'createEnvironment').mockResolvedValueOnce(Err(new CreateEnvironmentError('creation_failed')));

        const accountName = uuid();
        const teamName = `${accountName}'s Team`;

        await expect(accountService.createAccount({ name: accountName })).rejects.toThrow('creation_failed');

        const account = await db.knex.select('*').from('_nango_accounts').where({ name: teamName }).first();
        expect(account).toBeUndefined();
    });

    it('should retrieve account context by secretKey', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        const plan = (await plans.createPlan(db.knex, { account_id: account.id, name: 'free' })).unwrap();
        const secret = (await secretService.getDefaultSecretForEnv(db.knex, environment!)).unwrap();
        const apiKeys = (
            await customerKeyService.search(db.knex, { type: 'environment', environmentId: environment!.id, accountId: account.id }, { withSecrets: true })
        ).unwrap();

        const bySecretKey = await accountService.getAccountContext({ secretKey: apiKeys[0]!.secret });

        expect(bySecretKey).toStrictEqual({
            account: {
                ...account,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            environment: {
                ...environment,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            plan: {
                ...plan,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            secret: {
                ...secret,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            auth: {
                source: 'customer_key',
                scopes: ['environment:*'],
                apiKeyId: expect.any(Number),
                apiKeyUuid: expect.any(String),
                apiKeyDisplayName: 'Default - Full access'
            }
        });
    });

    it('should authenticate an account API key without a relation', async () => {
        const account = await createTestAccount();
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });
        const apiKey = (
            await customerKeyService.createAccountApiKey(db.knex, {
                accountId: account.id,
                displayName: 'Account automation',
                scopes: ['account:environments:create']
            })
        ).unwrap();

        const relations = await db.knex('customer_keys_relations').where({ customer_key_id: apiKey.id });
        const context = await accountService.getAccountContextByApiKey({ secretKey: apiKey.secret });

        expect(relations).toHaveLength(0);
        expect(context).toMatchObject({
            account: { id: account.id },
            auth: {
                source: 'customer_key',
                scopes: ['account:environments:create'],
                apiKeyId: apiKey.id,
                apiKeyUuid: expect.any(String),
                apiKeyDisplayName: 'Account automation'
            },
            principal: {
                type: 'api_key',
                source: 'customer_key',
                accountId: account.id,
                scopes: ['account:environments:create'],
                environmentIds: [],
                keyId: apiKey.id
            }
        });
        expect(context?.environment).toBeUndefined();
        expect(context?.secret).toBeUndefined();
    });

    it('should not infer an environment when a key has multiple environment relations', async () => {
        const account = await createTestAccount();
        const firstEnvironment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        const secondEnvironment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });
        const [apiKey] = (
            await customerKeyService.search(db.knex, { type: 'environment', environmentId: firstEnvironment.id, accountId: account.id }, { withSecrets: true })
        ).unwrap();

        await db.knex('customer_keys_relations').insert({
            customer_key_id: apiKey!.id,
            entity_type: 'environment',
            entity_id: secondEnvironment.id
        });

        const context = await accountService.getAccountContextByApiKey({ secretKey: apiKey!.secret });

        expect(context?.principal.environmentIds).toEqual([firstEnvironment.id, secondEnvironment.id].sort((a, b) => a - b));
        expect(context?.environment).toBeUndefined();
        await expect(accountService.getAccountContext({ secretKey: apiKey!.secret })).resolves.toBeNull();
    });

    it('should ignore an environment relation owned by another account', async () => {
        const firstAccount = await createTestAccount();
        const firstEnvironment = (await environmentService.createEnvironment(db.knex, { accountId: firstAccount.id, name: uuid() })).unwrap().environment;
        await plans.createPlan(db.knex, { account_id: firstAccount.id, name: 'free' });
        const secondAccount = await createTestAccount();
        const secondEnvironment = (await environmentService.createEnvironment(db.knex, { accountId: secondAccount.id, name: uuid() })).unwrap().environment;
        const [apiKey] = (
            await customerKeyService.search(
                db.knex,
                { type: 'environment', environmentId: firstEnvironment.id, accountId: firstAccount.id },
                { withSecrets: true }
            )
        ).unwrap();

        await db.knex('customer_keys_relations').where({ customer_key_id: apiKey!.id }).update({ entity_id: secondEnvironment.id });

        const context = await accountService.getAccountContextByApiKey({ secretKey: apiKey!.secret });

        expect(context?.account.id).toBe(firstAccount.id);
        expect(context?.principal.environmentIds).toEqual([]);
        expect(context?.environment).toBeUndefined();
    });

    it('should return null when customer key is missing (no fallback to api_secrets)', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });

        await db.knex('customer_keys_relations').where({ entity_type: 'environment', entity_id: environment!.id }).delete();
        await db.knex('customer_keys').where({ account_id: account.id, key_type: 'api' }).delete();

        const bySecretKey = await accountService.getAccountContext({ secretKey: environment!.secret_key });

        expect(bySecretKey).toBeNull();
    });

    it('should prefer customer key scopes when both tables match the same secret', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });
        const apiKeys = (
            await customerKeyService.search(db.knex, { type: 'environment', environmentId: environment!.id, accountId: account.id }, { withSecrets: true })
        ).unwrap();

        await db
            .knex('customer_keys')
            .update({ scopes: ['environment:deploy'] })
            .where({ account_id: account.id, key_type: 'api' })
            .whereNull('deleted_at');

        const bySecretKey = await accountService.getAccountContext({ secretKey: apiKeys[0]!.secret });

        expect(bySecretKey?.auth).toStrictEqual({
            source: 'customer_key',
            scopes: ['environment:deploy'],
            apiKeyId: expect.any(Number),
            apiKeyUuid: expect.any(String),
            apiKeyDisplayName: 'Default - Full access'
        });
    });

    it('should return null when matching customer key is soft-deleted (no fallback to api_secrets)', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });

        await db.knex('customer_keys').update({ deleted_at: new Date() }).where({ account_id: account.id, key_type: 'api' });

        const bySecretKey = await accountService.getAccountContext({ secretKey: environment!.secret_key });

        expect(bySecretKey).toBeNull();
    });

    describe('expiring customer keys', () => {
        async function createExpiringKey(expiresAt: Date) {
            const { account, env } = await seedAccountEnvAndUser();
            return (
                await customerKeyService.createApiKey(db.knex, { accountId: account.id, environmentId: env.id, displayName: `expiring-${uuid()}`, expiresAt })
            ).unwrap();
        }

        it('resolves a key that has not expired yet', async () => {
            const apiKey = await createExpiringKey(new Date(Date.now() + 60 * 1000));

            expect(await accountService.getAccountContextByApiKey({ secretKey: apiKey.secret })).not.toBeNull();
            expect(await accountService.getAccountContext({ secretKey: apiKey.secret })).not.toBeNull();
        });

        it('rejects an expired key without marking it as used', async () => {
            const apiKey = await createExpiringKey(new Date(Date.now() - 1000));

            expect(await accountService.getAccountContextByApiKey({ secretKey: apiKey.secret })).toBeNull();
            expect(await accountService.getAccountContext({ secretKey: apiKey.secret })).toBeNull();
            const row = await db.knex<DBCustomerKey>('customer_keys').select('last_used_at').where({ id: apiKey.id }).first();
            expect(row?.last_used_at).toBeNull();
        });

        it('rejects a sandbox token whose parent key has expired', async () => {
            const apiKey = await createExpiringKey(new Date(Date.now() + 60 * 1000));
            const signingSecret = decryptSandboxSigningSecret(apiKey);
            if (!signingSecret) {
                throw new Error('Failed to decrypt sandbox signing secret');
            }
            const sandboxToken = createSandboxApiKeyToken({
                parentApiKeyId: apiKey.id,
                signingSecret,
                purpose: 'dryrun',
                dryrunId: '00000000-0000-4000-8000-000000000001',
                expiresAt: new Date(Date.now() + 60 * 1000)
            });
            expect(await accountService.getAccountContext({ secretKey: sandboxToken })).not.toBeNull();

            await db
                .knex('customer_keys')
                .where({ id: apiKey.id })
                .update({ expires_at: new Date(Date.now() - 1000) });

            expect(await accountService.getAccountContext({ secretKey: sandboxToken })).toBeNull();
        });
    });

    describe('customer keys with an IP allowlist', () => {
        async function createKey(allowedIps: string[], hasFeature = true) {
            const { account, env } = await seedAccountEnvAndUser({ plan: { has_api_key_ip_allowlist: hasFeature } });
            return (
                await customerKeyService.createApiKey(db.knex, { accountId: account.id, environmentId: env.id, displayName: `allowlist-${uuid()}`, allowedIps })
            ).unwrap();
        }

        it('resolves a key from an address or a range in its allowlist', async () => {
            const apiKey = await createKey(['203.0.113.7', '10.0.0.0/8', '192.168.1.7/24']);

            for (const ip of ['203.0.113.7', '10.1.2.3', '::ffff:10.1.2.3', '::FFFF:a01:203', '192.168.1.200']) {
                const context = await accountService.getAccountContextByApiKey({ secretKey: apiKey.secret, ip });
                expect(context?.auth.apiKeyId, ip).toBe(apiKey.id);
            }
        });

        it('rejects a key from any other address without marking it as used', async () => {
            const apiKey = await createKey(['203.0.113.7', '10.0.0.0/8']);

            for (const ip of ['203.0.113.8', '11.0.0.1', '2001:db8::1', 'fe80::1%eth0', 'not-an-ip', undefined]) {
                expect(await accountService.getAccountContextByApiKey({ secretKey: apiKey.secret, ip }), String(ip)).toBeNull();
            }
            const row = await db.knex<DBCustomerKey>('customer_keys').select('last_used_at').where({ id: apiKey.id }).first();
            expect(row?.last_used_at).toBeNull();
        });

        it('resolves a key from any address while the plan does not have the feature', async () => {
            const apiKey = await createKey(['203.0.113.7'], false);

            for (const ip of ['203.0.113.8', undefined]) {
                expect(await accountService.getAccountContextByApiKey({ secretKey: apiKey.secret, ip }), String(ip)).not.toBeNull();
            }
        });

        it('resolves a key with an empty allowlist from any address', async () => {
            const apiKey = await createKey([]);

            for (const ip of ['203.0.113.8', 'not-an-ip', undefined]) {
                expect(await accountService.getAccountContextByApiKey({ secretKey: apiKey.secret, ip }), String(ip)).not.toBeNull();
            }
        });
    });

    it('should return null when matching customer key relation is not environment-scoped (no fallback to api_secrets)', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });

        const apiKey = await db.knex('customer_keys').select('id').where({ account_id: account.id, key_type: 'api' }).whereNull('deleted_at').first();

        expect(apiKey).toBeDefined();

        await db.knex('customer_keys_relations').where({ customer_key_id: apiKey!.id }).delete();
        await db.knex('customer_keys_relations').insert({
            customer_key_id: apiKey!.id,
            entity_type: 'account',
            entity_id: account.id
        });

        const bySecretKey = await accountService.getAccountContext({ secretKey: environment!.secret_key });

        expect(bySecretKey).toBeNull();
    });

    it('should return null when secretKey does not match either table', async () => {
        const bySecretKey = await accountService.getAccountContext({ secretKey: uuid() });

        expect(bySecretKey).toBeNull();
    });

    it('should retrieve account context by sandbox API key token', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        const plan = (await plans.createPlan(db.knex, { account_id: account.id, name: 'free' })).unwrap();
        const secret = (await secretService.getDefaultSecretForEnv(db.knex, environment!)).unwrap();
        const apiKeys = (
            await customerKeyService.search(db.knex, { type: 'environment', environmentId: environment!.id, accountId: account.id }, { withSecrets: true })
        ).unwrap();
        const apiKey = apiKeys[0]!;
        const signingSecret = decryptSandboxSigningSecret(apiKey)!;
        const dryrunId = '00000000-0000-4000-8000-000000000001';

        const sandboxToken = createSandboxApiKeyToken({
            parentApiKeyId: apiKey.id,
            signingSecret,
            purpose: 'dryrun',
            dryrunId,
            expiresAt: new Date(Date.now() + 60 * 1000)
        });

        const bySecretKey = await accountService.getAccountContext({ secretKey: sandboxToken });

        expect(sandboxToken).toMatch(/^nango_sbx_v1_/);
        expect(bySecretKey).toStrictEqual({
            account: {
                ...account,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            environment: {
                ...environment,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            plan: {
                ...plan,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            secret: {
                ...secret,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            auth: {
                source: 'sandbox_token',
                scopes: ['environment:*', 'environment:connections:read', 'environment:integrations:read', 'environment:proxy'],
                apiKeyId: apiKey.id,
                apiKeyUuid: expect.any(String),
                purpose: 'dryrun',
                dryrunId
            }
        });
    });

    it('should restrict deploy sandbox API keys to the current parent deploy scope', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        if (!environment) {
            throw new Error('Failed to create test environment');
        }
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });
        const parentKey = (
            await customerKeyService.createApiKey(db.knex, {
                accountId: account.id,
                environmentId: environment.id,
                displayName: `sandbox-deploy-parent-${uuid()}`,
                scopes: ['environment:deploy', 'environment:records:read']
            })
        ).unwrap();
        const signingSecret = decryptSandboxSigningSecret(parentKey);
        if (!signingSecret) {
            throw new Error('Failed to decrypt sandbox signing secret');
        }
        const deploymentId = '00000000-0000-4000-8000-000000000002';
        const sandboxToken = createSandboxApiKeyToken({
            parentApiKeyId: parentKey.id,
            signingSecret,
            purpose: 'deploy',
            deploymentId,
            expiresAt: new Date(Date.now() + 60 * 1000)
        });

        const bySecretKey = await accountService.getAccountContext({ secretKey: sandboxToken });

        expect(bySecretKey?.auth).toStrictEqual({
            source: 'sandbox_token',
            scopes: ['environment:deploy'],
            apiKeyId: parentKey.id,
            apiKeyUuid: expect.any(String),
            purpose: 'deploy',
            deploymentId
        });

        await customerKeyService.updateApiKey(db.knex, parentKey.id, { scopes: ['environment:records:read'] }, environment.id);

        const afterDeployScopeRemoval = await accountService.getAccountContext({ secretKey: sandboxToken });
        expect(afterDeployScopeRemoval?.auth).toStrictEqual({
            source: 'sandbox_token',
            scopes: [],
            apiKeyId: parentKey.id,
            apiKeyUuid: expect.any(String),
            purpose: 'deploy',
            deploymentId
        });
    });

    it('should return null when sandbox API key token is expired', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });
        const apiKeys = (
            await customerKeyService.search(db.knex, { type: 'environment', environmentId: environment!.id, accountId: account.id }, { withSecrets: true })
        ).unwrap();
        const signingSecret = decryptSandboxSigningSecret(apiKeys[0]!)!;
        const now = Date.now();
        const sandboxToken = createSandboxApiKeyToken({
            parentApiKeyId: apiKeys[0]!.id,
            signingSecret,
            purpose: 'dryrun',
            dryrunId: '00000000-0000-4000-8000-000000000001',
            expiresAt: new Date(now - 60 * 1000),
            issuedAt: now - 120 * 1000
        });

        const bySecretKey = await accountService.getAccountContext({ secretKey: sandboxToken });

        expect(bySecretKey).toBeNull();
    });

    it('should return null when sandbox API key token parent key is soft-deleted', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });
        const apiKeys = (
            await customerKeyService.search(db.knex, { type: 'environment', environmentId: environment!.id, accountId: account.id }, { withSecrets: true })
        ).unwrap();
        const apiKey = apiKeys[0]!;
        const signingSecret = decryptSandboxSigningSecret(apiKey)!;

        const sandboxToken = createSandboxApiKeyToken({
            parentApiKeyId: apiKey.id,
            signingSecret,
            purpose: 'dryrun',
            dryrunId: '00000000-0000-4000-8000-000000000001',
            expiresAt: new Date(Date.now() + 60 * 1000)
        });

        await db.knex('customer_keys').where({ id: apiKey.id }).update({ deleted_at: new Date() });

        const bySecretKey = await accountService.getAccountContext({ secretKey: sandboxToken });

        expect(bySecretKey).toBeNull();
    });

    it('should apply current parent scopes when resolving sandbox API key token', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });

        const parentKey = (
            await customerKeyService.createApiKey(db.knex, {
                accountId: account.id,
                environmentId: environment!.id,
                displayName: `sandbox-parent-${uuid()}`,
                scopes: ['environment:functions:dryrun']
            })
        ).unwrap();
        const signingSecret = decryptSandboxSigningSecret(parentKey)!;
        const dryrunId = '00000000-0000-4000-8000-000000000001';

        const sandboxToken = createSandboxApiKeyToken({
            parentApiKeyId: parentKey.id,
            signingSecret,
            purpose: 'dryrun',
            dryrunId,
            expiresAt: new Date(Date.now() + 60 * 1000)
        });

        await customerKeyService.updateApiKey(db.knex, parentKey.id, { scopes: ['environment:records:read'] }, environment!.id);

        const bySecretKey = await accountService.getAccountContext({ secretKey: sandboxToken });

        expect(bySecretKey?.auth).toStrictEqual({
            source: 'sandbox_token',
            scopes: ['environment:records:read', 'environment:connections:read', 'environment:integrations:read', 'environment:proxy'],
            apiKeyId: parentKey.id,
            apiKeyUuid: expect.any(String),
            purpose: 'dryrun',
            dryrunId
        });
    });

    it('should debounce customer key last_used_at updates when resolving by secretKey', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });
        const apiKeys = (
            await customerKeyService.search(db.knex, { type: 'environment', environmentId: environment!.id, accountId: account.id }, { withSecrets: true })
        ).unwrap();
        const customerKeySecret = apiKeys[0]!.secret;

        const initial = await accountService.getAccountContext({ secretKey: customerKeySecret });
        expect(initial?.auth?.source).toBe('customer_key');
        const apiKeyId = initial?.auth?.apiKeyId;
        expect(apiKeyId).toBeDefined();

        const firstLastUsedAt = (await db.knex('customer_keys').select('last_used_at').where({ id: apiKeyId! }).first())?.last_used_at;
        expect(firstLastUsedAt).toBeTruthy();

        const recentTimestamp = new Date(Date.now() - 5 * 1000);
        await db.knex('customer_keys').where({ id: apiKeyId! }).update({ last_used_at: recentTimestamp });

        await accountService.getAccountContext({ secretKey: customerKeySecret });
        const secondLastUsedAt = (await db.knex('customer_keys').select('last_used_at').where({ id: apiKeyId! }).first())?.last_used_at;
        expect(new Date(secondLastUsedAt).toISOString()).toBe(recentTimestamp.toISOString());

        const staleTimestamp = new Date(Date.now() - 2 * 60 * 1000);
        await db.knex('customer_keys').where({ id: apiKeyId! }).update({ last_used_at: staleTimestamp });

        await accountService.getAccountContext({ secretKey: customerKeySecret });
        const thirdLastUsedAt = (await db.knex('customer_keys').select('last_used_at').where({ id: apiKeyId! }).first())?.last_used_at;
        expect(new Date(thirdLastUsedAt).getTime()).toBeGreaterThan(staleTimestamp.getTime());
    });

    it('should return environment:* scopes for internalSecretKey (api_secret path)', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });
        const secret = (await secretService.getDefaultSecretForEnv(db.knex, environment!)).unwrap();

        const result = await accountService.getAccountContextByApiKey({ internalSecretKey: secret.secret });

        expect(result?.auth).toStrictEqual({
            source: 'api_secret',
            scopes: ['environment:*']
        });
    });

    describe('getPersistAuthContext', () => {
        it('should return exactly the narrow context fields', async () => {
            const { account, env, plan, secret } = await seedAccountEnvAndUser();

            const result = (await accountService.getPersistAuthContext(secret.secret)).unwrap();

            expect(result).toStrictEqual({
                account: { id: account.id, uuid: account.uuid },
                environment: { id: env.id, name: env.name },
                plan: { id: plan.id, name: 'free', records_store: plan.records_store }
            });
        });

        it('should return null for an unknown key', async () => {
            const result = (await accountService.getPersistAuthContext(`nango_secret_key_${uuid()}`)).unwrap();
            expect(result).toBeNull();
        });

        it('should return null for a deleted environment', async () => {
            const { env, secret } = await seedAccountEnvAndUser();
            await db.knex('_nango_environments').where({ id: env.id }).update({ deleted: true, deleted_at: new Date() });

            const result = (await accountService.getPersistAuthContext(secret.secret)).unwrap();
            expect(result).toBeNull();
        });

        it('should return null for a non-default secret', async () => {
            const { env } = await seedAccountEnvAndUser();
            const pending = (await secretService.createSecret(db.knex, { environmentId: env.id, isDefault: false })).unwrap();

            const result = (await accountService.getPersistAuthContext(pending.secret)).unwrap();
            expect(result).toBeNull();
        });

        it('should resolve env-var keys before the DB lookup', async () => {
            const account = await createTestAccount();
            const envName = uuid();
            const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: envName })).unwrap().environment;
            await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });

            const envVarName = `NANGO_SECRET_KEY_${envName.toUpperCase()}`;
            const envVarKey = `nango_secret_key_${uuid()}`;
            process.env[envVarName] = envVarKey;
            try {
                const result = (await accountService.getPersistAuthContext(envVarKey)).unwrap();
                expect(result?.environment.id).toBe(environment!.id);
                expect(result?.account.id).toBe(account.id);
            } finally {
                // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
                delete process.env[envVarName];
            }
        });

        it('should serve from cache within the TTL when enabled', async () => {
            const previous = envs.AUTH_PERSIST_CONTEXT_CACHE_ENABLED;
            (envs as { AUTH_PERSIST_CONTEXT_CACHE_ENABLED: boolean }).AUTH_PERSIST_CONTEXT_CACHE_ENABLED = true;
            const incrementSpy = vi.spyOn(metrics, 'increment');
            try {
                const { env, secret } = await seedAccountEnvAndUser();

                // First lookup: miss -> resolved from the DB and cached
                const first = (await accountService.getPersistAuthContext(secret.secret)).unwrap();
                expect(first?.environment.id).toBe(env.id);
                expect(incrementSpy).toHaveBeenCalledWith(metrics.Types.AUTH_CONTEXT_CACHE, 1, { cache: 'persist_internal_secret', result: 'miss' });

                // Break the DB row; a cache hit must still resolve, proving it is served from the cache
                await db.knex('api_secrets').where({ environment_id: env.id }).update({ hashed: uuid() });
                incrementSpy.mockClear();

                const second = (await accountService.getPersistAuthContext(secret.secret)).unwrap();
                expect(incrementSpy).toHaveBeenCalledWith(metrics.Types.AUTH_CONTEXT_CACHE, 1, { cache: 'persist_internal_secret', result: 'hit' });
                expect(second).toStrictEqual(first);
            } finally {
                (envs as { AUTH_PERSIST_CONTEXT_CACHE_ENABLED: boolean }).AUTH_PERSIST_CONTEXT_CACHE_ENABLED = previous;
            }
        });

        it('should not cache when disabled (default)', async () => {
            expect(envs.AUTH_PERSIST_CONTEXT_CACHE_ENABLED).toBe(false);
            const incrementSpy = vi.spyOn(metrics, 'increment');
            const { env, secret } = await seedAccountEnvAndUser();

            const first = (await accountService.getPersistAuthContext(secret.secret)).unwrap();
            expect(first?.environment.id).toBe(env.id);

            // With caching off, the next lookup goes to the (now broken) DB and returns null
            await db.knex('api_secrets').where({ environment_id: env.id }).update({ hashed: uuid() });
            const second = (await accountService.getPersistAuthContext(secret.secret)).unwrap();
            expect(second).toBeNull();
            expect(incrementSpy).not.toHaveBeenCalledWith(metrics.Types.AUTH_CONTEXT_CACHE, 1, expect.anything());
        });
    });

    describe('getPersistAuthContextByEnvironmentId', () => {
        it('should return exactly the narrow context fields', async () => {
            const { account, env, plan } = await seedAccountEnvAndUser();

            const result = (await accountService.getPersistAuthContextByEnvironmentId(env.id)).unwrap();

            expect(result).toStrictEqual({
                account: { id: account.id, uuid: account.uuid },
                environment: { id: env.id, name: env.name },
                plan: { id: plan.id, name: 'free', records_store: plan.records_store }
            });
        });

        it('should return null for a deleted environment', async () => {
            const { env } = await seedAccountEnvAndUser();
            await db.knex('_nango_environments').where({ id: env.id }).update({ deleted: true, deleted_at: new Date() });

            const result = (await accountService.getPersistAuthContextByEnvironmentId(env.id)).unwrap();
            expect(result).toBeNull();
        });

        it('should return null for an unknown id', async () => {
            const result = (await accountService.getPersistAuthContextByEnvironmentId(2147483647)).unwrap();
            expect(result).toBeNull();
        });
    });

    describe('getTaskTokenAccountContext', () => {
        const secretFields = ['secret_key', 'pending_secret_key', 'hmac_key', 'otlp_settings'] as const;

        it('returns and caches an environment without secret columns', async () => {
            const previous = envs.AUTH_TASK_TOKEN_CONTEXT_CACHE_ENABLED;
            (envs as { AUTH_TASK_TOKEN_CONTEXT_CACHE_ENABLED: boolean }).AUTH_TASK_TOKEN_CONTEXT_CACHE_ENABLED = true;
            try {
                const { env } = await seedAccountEnvAndUser();
                const first = (await accountService.getTaskTokenAccountContext(env.id)).unwrap();
                expect(first?.account.id).toBe(env.account_id);
                expect(first?.environment.id).toBe(env.id);
                expect(first?.environment.name).toBe(env.name);
                for (const field of secretFields) {
                    expect(first?.environment).not.toHaveProperty(field);
                }

                await db.knex('_nango_environments').where({ id: env.id }).update({ name: 'renamed-after-cache' });
                const second = (await accountService.getTaskTokenAccountContext(env.id)).unwrap();
                expect(second?.environment.name).toBe(env.name);
                for (const field of secretFields) {
                    expect(second?.environment).not.toHaveProperty(field);
                }
            } finally {
                (envs as { AUTH_TASK_TOKEN_CONTEXT_CACHE_ENABLED: boolean }).AUTH_TASK_TOKEN_CONTEXT_CACHE_ENABLED = previous;
            }
        });

        it('returns null for a deleted environment and an unknown id', async () => {
            const { env } = await seedAccountEnvAndUser();
            await db.knex('_nango_environments').where({ id: env.id }).update({ deleted: true, deleted_at: new Date() });
            expect((await accountService.getTaskTokenAccountContext(env.id)).unwrap()).toBeNull();
            expect((await accountService.getTaskTokenAccountContext(2147483647)).unwrap()).toBeNull();
        });
    });

    it('should return environment:* scopes for env var key (env_var path)', async () => {
        const account = await createTestAccount();
        const envName = uuid();
        await environmentService.createEnvironment(db.knex, { accountId: account.id, name: envName });
        await plans.createPlan(db.knex, { account_id: account.id, name: 'free' });

        const envVarName = `NANGO_SECRET_KEY_${envName.toUpperCase()}`;
        const envVarKey = `nango_secret_key_${uuid()}`;
        process.env[envVarName] = envVarKey;
        try {
            const result = await accountService.getAccountContextByApiKey({ secretKey: envVarKey });

            expect(result?.auth).toStrictEqual({
                source: 'env_var',
                scopes: ['environment:*']
            });
        } finally {
            // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
            delete process.env[envVarName];
        }
    });

    it('should retrieve account context by publicKey', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        const plan = (await plans.createPlan(db.knex, { account_id: account.id, name: 'free' })).unwrap();
        const secret = (await secretService.getDefaultSecretForEnv(db.knex, environment!)).unwrap();

        const byPublicKey = await accountService.getAccountContext({ publicKey: environment!.public_key });

        expect(byPublicKey).toStrictEqual({
            account: {
                ...account,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            environment: {
                ...environment,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            plan: {
                ...plan,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            secret: {
                ...secret,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            }
        });
    });

    it('should retrieve account context by environment uuid', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        const plan = (await plans.createPlan(db.knex, { account_id: account.id, name: 'free' })).unwrap();
        const secret = (await secretService.getDefaultSecretForEnv(db.knex, environment!)).unwrap();

        const byUuid = await accountService.getAccountContext({ environmentUuid: environment!.uuid });

        expect(byUuid).toStrictEqual({
            account: {
                ...account,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            environment: {
                ...environment,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            plan: {
                ...plan,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            secret: {
                ...secret,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            }
        });
    });

    it('should retrieve account context by account uuid', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        const plan = (await plans.createPlan(db.knex, { account_id: account.id, name: 'free' })).unwrap();
        const secret = (await secretService.getDefaultSecretForEnv(db.knex, environment!)).unwrap();

        const byAccountUuid = await accountService.getAccountContext({ accountUuid: account.uuid, envName: environment!.name });

        expect(byAccountUuid).toStrictEqual({
            account: {
                ...account,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            environment: {
                ...environment,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            plan: {
                ...plan,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            secret: {
                ...secret,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            }
        });
    });

    it('should retrieve account context by accountId and envName', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        const plan = (await plans.createPlan(db.knex, { account_id: account.id, name: 'free' })).unwrap();
        const secret = (await secretService.getDefaultSecretForEnv(db.knex, environment!)).unwrap();

        const byAccountId = await accountService.getAccountContext({ accountId: account.id, envName: environment!.name });

        expect(byAccountId).toStrictEqual({
            account: {
                ...account,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            environment: {
                ...environment,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            plan: {
                ...plan,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            secret: {
                ...secret,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            }
        });
    });

    it('should retrieve account context by environmentId', async () => {
        const account = await createTestAccount();
        const environment = (await environmentService.createEnvironment(db.knex, { accountId: account.id, name: uuid() })).unwrap().environment;
        const plan = (await plans.createPlan(db.knex, { account_id: account.id, name: 'free' })).unwrap();
        const secret = (await secretService.getDefaultSecretForEnv(db.knex, environment!)).unwrap();

        const byEnvironmentId = await accountService.getAccountContext({ environmentId: environment!.id });

        expect(byEnvironmentId).toStrictEqual({
            account: {
                ...account,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            environment: {
                ...environment,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            plan: {
                ...plan,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            },
            secret: {
                ...secret,
                created_at: expect.toBeIsoDateTimezone(),
                updated_at: expect.toBeIsoDateTimezone()
            }
        });
    });
});
