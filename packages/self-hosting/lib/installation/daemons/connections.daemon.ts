import tracer from 'dd-trace';

import { isDbConfigured } from '@nangohq/database';
import { hostedTelemetry } from '@nangohq/hosted-telemetry';
import { cancellableDaemon, flags, getLogger } from '@nangohq/utils';

import { countActiveAndTotalConnections, countBillableConnections } from '../connections.js';
import { installationLicense } from '../identity.js';

import type { LicenseBillableConnections } from '@nangohq/types';

const logger = getLogger('daemon.connections');

const TICK_INTERVAL_MS = 60 * 60 * 1000;

export async function connectionsDaemon(): Promise<{ abort: () => Promise<void> } | undefined> {
    if (!flags.hasHostedTelemetryConnections) {
        logger.info('Skipping (FLAG_HOSTED_TELEMETRY_CONNECTIONS_ENABLED is false)');
        return;
    }
    if (!isDbConfigured()) {
        logger.warning('Skipping (the main database is not configured)');
        return;
    }

    const billableConnections = await licensedBillableConnections();
    logger.info(billableConnections ? `Recording connection counts, the billable ones by the tag ${billableConnections.tag}` : 'Recording connection counts');
    return cancellableDaemon({
        tickIntervalMs: TICK_INTERVAL_MS,
        tick: async () => {
            await recordConnections();
            if (billableConnections) {
                await recordBillableConnections(billableConnections);
            }
        },
        onError: (err) => {
            logger.error('Tick failed unexpectedly', err);
        }
    });
}

async function licensedBillableConnections(): Promise<LicenseBillableConnections | undefined> {
    if (!flags.hasHostedTelemetryBillableConnections) {
        logger.info('Not recording billable connections (FLAG_HOSTED_TELEMETRY_BILLABLE_CONNECTIONS_ENABLED is false)');
        return;
    }
    const license = await installationLicense();
    if (license.isErr()) {
        logger.info(`Not recording billable connections (${license.error.message})`);
        return;
    }
    return license.value.billable_connections;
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

export async function recordBillableConnections(billableConnections: LicenseBillableConnections): Promise<void> {
    await tracer.trace('nango.self_hosting.daemon.billable_connections', async (span) => {
        const counts = await countBillableConnections(billableConnections);
        if (counts.isErr()) {
            span?.setTag('error', counts.error);
            logger.error('Could not count the billable connections', counts.error);
            return;
        }
        const { connections, organizations } = counts.value;
        for (const [scope, buckets] of Object.entries(connections)) {
            for (const [bucket, count] of Object.entries(buckets)) {
                hostedTelemetry.gauge('nango.hosted_metric.billable_connections', count, { is_production: scope === 'production', bucket });
            }
        }
        for (const [environments, count] of Object.entries(organizations)) {
            hostedTelemetry.gauge('nango.hosted_metric.billable_connection_tags', count, { environments });
        }
        span?.addTags({
            'organizations.production': organizations.production,
            'organizations.other': organizations.other,
            'organizations.all': organizations.all
        });
        logger.info(`Recorded ${organizations.all} billable organizations, ${organizations.production} of them in production environments`);
    });
}
