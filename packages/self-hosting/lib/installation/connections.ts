import db from '@nangohq/database';
import { Err, Ok } from '@nangohq/utils';

import type { LicenseBillableConnections } from '@nangohq/types';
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

export interface BillableConnectionCounts {
    connections: Record<'production' | 'other', Record<'billable' | 'non_billable' | 'unknown', number>>;
    /** Distinct values of the organization tag among the billable connections. `all` counts a value once, so it is not the sum of the other two. */
    organizations: Record<'production' | 'other' | 'all', number>;
}

interface BillableConnectionRow {
    is_production: boolean | null;
    billable: string;
    non_billable: string;
    unknown: string;
    organizations: string;
}

export async function countBillableConnections({ tag, skip }: LicenseBillableConnections): Promise<Result<BillableConnectionCounts>> {
    try {
        const connections = db.readOnly
            .from('_nango_connections as c')
            .join('_nango_environments as e', 'e.id', 'c.environment_id')
            .whereNull('c.deleted_at')
            .select(
                'e.is_production',
                db.readOnly.raw('c.tags->>? as organization', [tag]),
                skip ? db.readOnly.raw('coalesce(c.tags->>? = any(?), false) as skipped', [skip.tag, skip.values]) : db.readOnly.raw('false as skipped')
            );
        // The rollup adds a row for the whole installation, where is_production is null.
        const rows = await db.readOnly
            .from(connections.as('connections'))
            .groupByRaw('rollup (is_production)')
            .select<BillableConnectionRow[]>(
                'is_production',
                db.readOnly.raw(
                    `count(*) filter (where not skipped and organization is not null) as billable,
                    count(*) filter (where skipped) as non_billable,
                    count(*) filter (where not skipped and organization is null) as unknown,
                    count(distinct organization) filter (where not skipped) as organizations`
                )
            );
        const row = (isProduction: boolean | null) => rows.find(({ is_production }) => is_production === isProduction);
        const buckets = (isProduction: boolean) => {
            const found = row(isProduction);
            return { billable: Number(found?.billable ?? 0), non_billable: Number(found?.non_billable ?? 0), unknown: Number(found?.unknown ?? 0) };
        };
        const organizations = (isProduction: boolean | null) => Number(row(isProduction)?.organizations ?? 0);
        return Ok({
            connections: { production: buckets(true), other: buckets(false) },
            organizations: { production: organizations(true), other: organizations(false), all: organizations(null) }
        });
    } catch (err) {
        return Err(err);
    }
}
