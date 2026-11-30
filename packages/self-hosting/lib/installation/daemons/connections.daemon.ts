import tracer from 'dd-trace';

import { isDbConfigured } from '@nangohq/database';
import { hostedTelemetry } from '@nangohq/hosted-telemetry';
import { cancellableDaemon, flags, getLogger } from '@nangohq/utils';

import { countActiveAndTotalConnections } from '../connections.js';

const logger = getLogger('daemon.connections');

const TICK_INTERVAL_MS = 60 * 60 * 1000;

export function connectionsDaemon(): { abort: () => Promise<void> } | undefined {
    if (!flags.hasHostedTelemetryConnections) {
        logger.info('Skipping (FLAG_HOSTED_TELEMETRY_CONNECTIONS_ENABLED is false)');
        return;
    }
    if (!isDbConfigured()) {
        logger.warning('Skipping (the main database is not configured)');
        return;
    }

    logger.info('Recording connection counts');
    return cancellableDaemon({
        tickIntervalMs: TICK_INTERVAL_MS,
        tick: () => recordConnections(),
        onError: (err) => {
            logger.error('Tick failed unexpectedly', err);
        }
    });
}

/** Nango bills on the highest value it received in the month, which is why this runs hourly rather than once at the end. */
export async function recordConnections(now = new Date()): Promise<void> {
    await tracer.trace('nango.self_hosting.daemon.connections', async (span) => {
        const counts = await countActiveAndTotalConnections(now);
        if (counts.isErr()) {
            span?.setTag('error', counts.error);
            logger.error('Could not count the connections', counts.error);
            return;
        }
        const record = (scope: 'production' | 'other') => {
            const { active, total } = counts.value[scope];
            const attributes = { is_production: scope === 'production' };
            hostedTelemetry.gauge('nango.hosted_metric.active_connections', active, attributes);
            hostedTelemetry.gauge('nango.hosted_metric.connections', total, attributes);
            span?.addTags({ [`${scope}.active`]: active, [`${scope}.total`]: total });
            logger.info(`Recorded ${active} active of ${total} connections in ${scope} environments this month`);
        };
        record('production');
        record('other');
    });
}
