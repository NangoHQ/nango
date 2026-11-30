import db from '@nangohq/database';
import { Err, Ok } from '@nangohq/utils';

import type { Result } from '@nangohq/utils';

export interface ConnectionCounts {
    active: number;
    total: number;
}

export async function countActiveAndTotalConnections(now: Date): Promise<Result<{ production: ConnectionCounts; other: ConnectionCounts }>> {
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    try {
        const rows = await db.readOnly
            .from('_nango_connections as c')
            .join('_nango_environments as e', 'e.id', 'c.environment_id')
            .groupBy('e.is_production')
            .select<{ is_production: boolean; active: string; total: string }[]>(
                'e.is_production',
                db.readOnly.raw('count(*) filter (where c.last_execution_at >= ? and c.last_execution_at < ?) as active', [monthStart, nextMonthStart]),
                db.readOnly.raw('count(*) filter (where c.deleted_at is null) as total')
            );
        const count = (isProduction: boolean): ConnectionCounts => {
            const row = rows.find(({ is_production }) => is_production === isProduction);
            return { active: Number(row?.active ?? 0), total: Number(row?.total ?? 0) };
        };
        return Ok({ production: count(true), other: count(false) });
    } catch (err) {
        return Err(err);
    }
}
