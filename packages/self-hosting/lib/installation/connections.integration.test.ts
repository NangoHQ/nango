import { beforeAll, describe, expect, it } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';

import { countActiveAndTotalConnections, countBillableConnections } from './connections.js';

describe('countActiveAndTotalConnections', () => {
    // A month no other test writes executions into, so rows seeded elsewhere never land in the active count.
    // The total has no such window, so it is asserted as a delta.
    const now = new Date('2031-03-15T10:00:00Z');
    const thisMonth = new Date('2031-03-03T00:00:00Z');
    const lastMonth = new Date('2031-02-27T00:00:00Z');
    const nextMonth = new Date('2031-04-01T00:00:00Z');

    beforeAll(async () => {
        await multipleMigrations();
    });

    it('counts the connections that ran a function in the month, soft-deleted ones included, and the live total, per production flag', async () => {
        const { production: productionBefore, other: otherBefore } = (await countActiveAndTotalConnections(now)).unwrap();
        const [account] = await db.knex.from('_nango_accounts').insert({ name: 'count-connections' }).returning<{ id: number }[]>('id');
        const environment = async (name: string, isProduction: boolean): Promise<number> => {
            const [row] = await db.knex
                .from('_nango_environments')
                .insert({ account_id: account!.id, name, is_production: isProduction })
                .returning<{ id: number }[]>('id');
            return row!.id;
        };
        const prod = await environment('prod', true);
        const dev = await environment('dev', false);
        const ran = async (environmentId: number, connectionId: string, lastExecutionAt: Date | null, deleted = false) => {
            await db.knex.from('_nango_connections').insert({
                environment_id: environmentId,
                provider_config_key: 'github',
                connection_id: connectionId,
                credentials: {},
                last_execution_at: lastExecutionAt,
                deleted,
                deleted_at: deleted ? now : null
            });
        };
        await ran(prod, 'ran-this-month', thisMonth);
        await ran(prod, 'ran-this-month-too', thisMonth);
        await ran(prod, 'ran-then-was-deleted', thisMonth, true);
        await ran(prod, 'ran-last-month', lastMonth);
        await ran(prod, 'ran-next-month', nextMonth);
        await ran(prod, 'never-ran', null);
        await ran(dev, 'dev-ran-this-month', thisMonth);

        expect((await countActiveAndTotalConnections(now)).unwrap()).toStrictEqual({
            production: { active: 3, total: productionBefore.total + 5 },
            other: { active: 1, total: otherBefore.total + 1 }
        });
    });
});

describe('countBillableConnections', () => {
    // Tag keys no other test writes, so rows seeded elsewhere are only ever unknown, which is asserted as a delta.
    const tag = 'billable_test_organization';
    const skipTag = 'billable_test_status';
    const skip = { tag: skipTag, values: ['dev', 'trial'] };

    beforeAll(async () => {
        await multipleMigrations();
    });

    it('puts each live connection in a bucket per production flag and counts the organizations of the billable ones once per scope, with and without a skip', async () => {
        const before = (await countBillableConnections({ tag, skip })).unwrap();
        const [account] = await db.knex.from('_nango_accounts').insert({ name: 'count-billable-connections' }).returning<{ id: number }[]>('id');
        const environment = async (name: string, isProduction: boolean): Promise<number> => {
            const [row] = await db.knex
                .from('_nango_environments')
                .insert({ account_id: account!.id, name, is_production: isProduction })
                .returning<{ id: number }[]>('id');
            return row!.id;
        };
        const prod = await environment('prod', true);
        const prodEu = await environment('prod-eu', true);
        const dev = await environment('dev', false);
        const connection = async (environmentId: number, connectionId: string, tags: Record<string, string>, deleted = false) => {
            await db.knex.from('_nango_connections').insert({
                environment_id: environmentId,
                provider_config_key: 'github',
                connection_id: connectionId,
                credentials: {},
                tags,
                deleted,
                deleted_at: deleted ? new Date() : null
            });
        };
        await connection(prod, 'acme-1', { [tag]: 'acme' });
        await connection(prod, 'acme-2', { [tag]: 'acme' });
        await connection(prodEu, 'acme-eu', { [tag]: 'acme' });
        await connection(prod, 'globex', { [tag]: 'globex' });
        await connection(prod, 'umbrella-paying', { [tag]: 'umbrella', [skipTag]: 'paid' });
        await connection(prod, 'initech-on-trial', { [tag]: 'initech', [skipTag]: 'trial' });
        await connection(prod, 'internal-test', { [skipTag]: 'dev' });
        await connection(prod, 'untagged', {});
        await connection(prod, 'status-only', { [skipTag]: 'paid' });
        await connection(prod, 'deleted', { [tag]: 'soylent' }, true);
        await connection(dev, 'acme-dev', { [tag]: 'acme' });
        await connection(dev, 'hooli-dev', { [tag]: 'hooli' });
        await connection(dev, 'hooli-test', { [tag]: 'hooli-test', [skipTag]: 'dev' });
        await connection(dev, 'untagged-dev', {});

        expect((await countBillableConnections({ tag, skip })).unwrap()).toStrictEqual({
            connections: {
                production: { billable: 5, non_billable: 2, unknown: before.connections.production.unknown + 2 },
                other: { billable: 2, non_billable: 1, unknown: before.connections.other.unknown + 1 }
            },
            organizations: { production: 3, other: 2, all: 4 }
        });
        expect((await countBillableConnections({ tag })).unwrap()).toStrictEqual({
            connections: {
                production: { billable: 6, non_billable: 0, unknown: before.connections.production.unknown + 3 },
                other: { billable: 3, non_billable: 0, unknown: before.connections.other.unknown + 1 }
            },
            organizations: { production: 4, other: 3, all: 6 }
        });
    });
});
