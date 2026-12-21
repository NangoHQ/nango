import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { hostedTelemetry } from '@nangohq/hosted-telemetry';
import { Err, flags, Ok } from '@nangohq/utils';

import { connectionsDaemon, recordBillableConnections, recordConnections } from './connections.daemon.js';

import type { BillableConnectionCounts, ConnectionCounts } from '../connections.js';
import type { License } from '@nangohq/types';
import type { Result } from '@nangohq/utils';

const none = { active: 0, total: 0 };
const database = vi.hoisted(() => ({ current: true }));
const counts = vi.hoisted(() => ({ current: undefined as unknown as Result<{ production: ConnectionCounts; other: ConnectionCounts }> }));
const billableCounts = vi.hoisted(() => ({ current: undefined as unknown as Result<BillableConnectionCounts> }));
const installationLicense = vi.hoisted(() => ({ current: undefined as unknown as Result<License> }));

vi.mock('@nangohq/hosted-telemetry', () => ({
    hostedTelemetry: { gauge: vi.fn() }
}));
vi.mock('@nangohq/database', () => ({
    isDbConfigured: () => database.current
}));
vi.mock('../connections.js', () => ({
    countActiveAndTotalConnections: () => Promise.resolve(counts.current),
    countBillableConnections: () => Promise.resolve(billableCounts.current)
}));
vi.mock('../identity.js', () => ({
    installationLicense: () => Promise.resolve(installationLicense.current)
}));

const active = 'nango.hosted_metric.active_connections';
const total = 'nango.hosted_metric.connections';
const billable = 'nango.hosted_metric.billable_connections';
const organizations = 'nango.hosted_metric.billable_connection_tags';

const license: License = {
    version: 1,
    installation_id: 'f4a2c0e1-7b3d-4e2a-9c1f-0a6d5e8b2c44',
    name: 'acme/prod',
    issued_at: '2026-10-22T13:00:00Z',
    expires_at: '2027-10-22T13:00:00Z',
    grace_until: '2028-01-22T13:00:00Z',
    telemetry: true
};
const billableConnections = { tag: 'organization_id', skip: { tag: 'billing_status', values: ['dev'] } };
const someBillableCounts: BillableConnectionCounts = {
    connections: { production: { billable: 5, non_billable: 2, unknown: 1 }, other: { billable: 3, non_billable: 0, unknown: 4 } },
    organizations: { production: 3, other: 2, all: 4 }
};
const billableGauges = [
    [billable, 5, { is_production: true, bucket: 'billable' }],
    [billable, 2, { is_production: true, bucket: 'non_billable' }],
    [billable, 1, { is_production: true, bucket: 'unknown' }],
    [billable, 3, { is_production: false, bucket: 'billable' }],
    [billable, 0, { is_production: false, bucket: 'non_billable' }],
    [billable, 4, { is_production: false, bucket: 'unknown' }],
    [organizations, 3, { environments: 'production' }],
    [organizations, 2, { environments: 'other' }],
    [organizations, 4, { environments: 'all' }]
];

beforeEach(() => {
    flags.hasHostedTelemetryConnections = true;
    flags.hasHostedTelemetryBillableConnections = true;
    database.current = true;
    counts.current = Ok({ production: none, other: none });
    billableCounts.current = Ok(someBillableCounts);
    installationLicense.current = Ok(license);
});

afterEach(() => {
    vi.clearAllMocks();
});

describe('connectionsDaemon', () => {
    it('does not start when the flag is off', async () => {
        flags.hasHostedTelemetryConnections = false;

        expect(await connectionsDaemon()).toBeUndefined();
        expect(hostedTelemetry.gauge).not.toHaveBeenCalled();
    });

    it('does not start when the main database is not configured', async () => {
        database.current = false;

        expect(await connectionsDaemon()).toBeUndefined();
        expect(hostedTelemetry.gauge).not.toHaveBeenCalled();
    });

    it('starts and records at once', async () => {
        counts.current = Ok({ production: { active: 2, total: 5 }, other: none });

        const daemon = await connectionsDaemon();
        expect(daemon).toBeDefined();
        await vi.waitFor(() => expect(hostedTelemetry.gauge).toHaveBeenCalledTimes(4));
        await daemon?.abort();

        expect(hostedTelemetry.gauge).toHaveBeenCalledWith(active, 2, { is_production: true });
        expect(hostedTelemetry.gauge).toHaveBeenCalledWith(total, 5, { is_production: true });
        expect(hostedTelemetry.gauge).toHaveBeenCalledWith(active, 0, { is_production: false });
        expect(hostedTelemetry.gauge).toHaveBeenCalledWith(total, 0, { is_production: false });
    });

    it('records the billable connections after the connection counts when the license names them', async () => {
        installationLicense.current = Ok({ ...license, billable_connections: billableConnections });

        const daemon = await connectionsDaemon();
        await vi.waitFor(() => expect(hostedTelemetry.gauge).toHaveBeenCalledTimes(4 + billableGauges.length));
        await daemon?.abort();

        expect(vi.mocked(hostedTelemetry.gauge).mock.calls.slice(4)).toStrictEqual(billableGauges);
    });

    it('records the connection counts alone when the billable connections flag is off', async () => {
        flags.hasHostedTelemetryBillableConnections = false;
        installationLicense.current = Ok({ ...license, billable_connections: billableConnections });

        const daemon = await connectionsDaemon();
        await vi.waitFor(() => expect(hostedTelemetry.gauge).toHaveBeenCalledTimes(4));
        await daemon?.abort();

        expect(vi.mocked(hostedTelemetry.gauge).mock.calls.map(([name]) => name)).toStrictEqual([active, total, active, total]);
    });

    it('records the connection counts alone when the license cannot be read', async () => {
        installationLicense.current = Err(new Error('NANGO_LICENSE is not set'));

        const daemon = await connectionsDaemon();
        await vi.waitFor(() => expect(hostedTelemetry.gauge).toHaveBeenCalledTimes(4));
        await daemon?.abort();

        expect(vi.mocked(hostedTelemetry.gauge).mock.calls.map(([name]) => name)).toStrictEqual([active, total, active, total]);
    });
});

describe('recordBillableConnections', () => {
    it('records the connections per production flag and bucket, then the organizations per scope', async () => {
        await recordBillableConnections(billableConnections);

        expect(vi.mocked(hostedTelemetry.gauge).mock.calls).toStrictEqual(billableGauges);
    });

    it('records nothing when the count fails', async () => {
        billableCounts.current = Err(new Error('database is down'));

        await recordBillableConnections(billableConnections);

        expect(hostedTelemetry.gauge).not.toHaveBeenCalled();
    });
});

describe('recordConnections', () => {
    it('records the active and the total count per production flag', async () => {
        counts.current = Ok({ production: { active: 2, total: 5 }, other: { active: 3, total: 4 } });

        await recordConnections(new Date('2026-11-24T10:00:00Z'));

        expect(vi.mocked(hostedTelemetry.gauge).mock.calls).toStrictEqual([
            [active, 2, { is_production: true }],
            [total, 5, { is_production: true }],
            [active, 3, { is_production: false }],
            [total, 4, { is_production: false }]
        ]);
    });

    it('records nothing when the count fails', async () => {
        counts.current = Err(new Error('database is down'));

        await recordConnections(new Date('2026-11-24T10:00:00Z'));

        expect(hostedTelemetry.gauge).not.toHaveBeenCalled();
    });
});
