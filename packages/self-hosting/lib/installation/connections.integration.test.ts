import { beforeAll, describe, expect, it } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';

import { countActiveAndTotalConnections } from './connections.js';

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
