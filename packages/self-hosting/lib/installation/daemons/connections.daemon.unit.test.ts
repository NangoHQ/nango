import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { hostedTelemetry } from '@nangohq/hosted-telemetry';
import { Err, flags, Ok } from '@nangohq/utils';

import { connectionsDaemon, recordConnections } from './connections.daemon.js';

import type { ConnectionCounts } from '../connections.js';
import type { Result } from '@nangohq/utils';

const none = { active: 0, total: 0 };
const database = vi.hoisted(() => ({ current: true }));
const counts = vi.hoisted(() => ({ current: undefined as unknown as Result<{ production: ConnectionCounts; other: ConnectionCounts }> }));

vi.mock('@nangohq/hosted-telemetry', () => ({
    hostedTelemetry: { gauge: vi.fn() }
}));
vi.mock('@nangohq/database', () => ({
    isDbConfigured: () => database.current
}));
vi.mock('../connections.js', () => ({
    countActiveAndTotalConnections: () => Promise.resolve(counts.current)
}));

const active = 'nango.hosted_metric.active_connections';
const total = 'nango.hosted_metric.connections';

beforeEach(() => {
    flags.hasHostedTelemetryConnections = true;
    database.current = true;
    counts.current = Ok({ production: none, other: none });
});

afterEach(() => {
    vi.clearAllMocks();
});

describe('connectionsDaemon', () => {
    it('does not start when the flag is off', () => {
        flags.hasHostedTelemetryConnections = false;

        expect(connectionsDaemon()).toBeUndefined();
        expect(hostedTelemetry.gauge).not.toHaveBeenCalled();
    });

    it('does not start when the main database is not configured', () => {
        database.current = false;

        expect(connectionsDaemon()).toBeUndefined();
        expect(hostedTelemetry.gauge).not.toHaveBeenCalled();
    });

    it('starts and records at once', async () => {
        counts.current = Ok({ production: { active: 2, total: 5 }, other: none });

        const daemon = connectionsDaemon();
        expect(daemon).toBeDefined();
        await vi.waitFor(() => expect(hostedTelemetry.gauge).toHaveBeenCalledTimes(4));
        await daemon?.abort();

        expect(hostedTelemetry.gauge).toHaveBeenCalledWith(active, 2, { is_production: true });
        expect(hostedTelemetry.gauge).toHaveBeenCalledWith(total, 5, { is_production: true });
        expect(hostedTelemetry.gauge).toHaveBeenCalledWith(active, 0, { is_production: false });
        expect(hostedTelemetry.gauge).toHaveBeenCalledWith(total, 0, { is_production: false });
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
