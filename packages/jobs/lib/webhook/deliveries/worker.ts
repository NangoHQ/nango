import tracer from 'dd-trace';

import db from '@nangohq/database';
import { logContextGetter, OtlpSpan } from '@nangohq/logs';
import { customerKeyService, externalWebhookService } from '@nangohq/shared';
import { cancellableDaemon, metrics, report } from '@nangohq/utils';
import { deliverOnce, toWebhookId, webhookDeliveriesService } from '@nangohq/webhooks';

import type { LogContextOrigin } from '@nangohq/logs';
import type { DBExternalWebhook, DBWebhookDelivery, WebhookDeliveryEventType } from '@nangohq/types';
import type { ClaimedWebhookDelivery } from '@nangohq/webhooks';

const QUEUE_STATS_INTERVAL_MS = 10_000;

const EVENTS = {
    'connection.created': { action: 'connection_create', operation: 'creation' },
    'connection.deleted': { action: 'connection_delete', operation: 'deletion' }
} as const satisfies Record<WebhookDeliveryEventType, { action: string; operation: string }>;

type Daemon = ReturnType<typeof cancellableDaemon>;

export class WebhookDeliveryWorker {
    private readonly maxConcurrency: number;
    private readonly envMaxConcurrency: number;
    private readonly tickIntervalMs: number;
    private readonly send: typeof deliverOnce;

    private readonly inFlightCountByEnv = new Map<number, number>();
    private readonly inFlight = new Set<Promise<void>>();
    private daemons: Daemon[] = [];

    constructor({
        maxConcurrency,
        envMaxConcurrency,
        tickIntervalMs,
        send = deliverOnce
    }: {
        maxConcurrency: number;
        envMaxConcurrency: number;
        tickIntervalMs: number;
        send?: typeof deliverOnce;
    }) {
        this.maxConcurrency = maxConcurrency;
        this.envMaxConcurrency = envMaxConcurrency;
        this.tickIntervalMs = tickIntervalMs;
        this.send = send;
    }

    start(): void {
        if (this.daemons.length > 0) {
            return;
        }
        this.daemons = [
            cancellableDaemon({ tick: () => this.claim(), tickIntervalMs: this.tickIntervalMs, onError: (err) => report(err) }),
            cancellableDaemon({ tick: () => this.reportQueueStats(), tickIntervalMs: QUEUE_STATS_INTERVAL_MS, onError: (err) => report(err) })
        ];
    }

    async stop(): Promise<void> {
        await Promise.all(this.daemons.map((daemon) => daemon.abort()));
        this.daemons = [];
        await Promise.all(this.inFlight);
    }

    async claim(): Promise<void> {
        const limit = this.maxConcurrency - this.inFlight.size;
        if (limit <= 0) {
            return;
        }

        const remainingByEnv = new Map([...this.inFlightCountByEnv].map(([environmentId, count]) => [environmentId, this.envMaxConcurrency - count]));
        const claimed = await tracer.trace('nango.jobs.daemon.webhookDeliveries', async (span) => {
            const res = await webhookDeliveriesService.claim(db.knex, { remainingByEnv, envMaxConcurrency: this.envMaxConcurrency, limit });
            span?.setTag('claimed', res.isOk() ? res.value.length : 0);
            return res;
        });
        if (claimed.isErr()) {
            throw claimed.error;
        }

        for (const row of claimed.value) {
            metrics.duration(metrics.Types.WEBHOOK_DELIVERY_LAG_MS, row.lag_ms, { type: 'auth', operation: EVENTS[row.event_type].operation });
            this.inFlightCountByEnv.set(row.environment_id, (this.inFlightCountByEnv.get(row.environment_id) ?? 0) + 1);
            const delivery = this.deliver(row)
                .catch(async (err: unknown) => {
                    report(new Error('webhook_delivery_failed', { cause: err }), { id: row.id });
                    // The claim already set the next retry of the row, so it is retried even if this fails.
                    const released = await webhookDeliveriesService.release(db.knex, { id: row.id, attempts: row.attempts, lastStatusCode: null });
                    if (released.isErr()) {
                        report(released.error, { id: row.id });
                    }
                })
                .finally(() => {
                    this.inFlight.delete(delivery);
                    const count = (this.inFlightCountByEnv.get(row.environment_id) ?? 1) - 1;
                    if (count > 0) {
                        this.inFlightCountByEnv.set(row.environment_id, count);
                    } else {
                        this.inFlightCountByEnv.delete(row.environment_id);
                    }
                });
            this.inFlight.add(delivery);
        }
    }

    private async deliver(row: ClaimedWebhookDelivery): Promise<void> {
        const { operation, action } = EVENTS[row.event_type];
        const dimensions = { type: 'auth', operation };

        if (row.environment_name === null) {
            (await webhookDeliveriesService.remove(db.knex, row)).unwrap();
            return;
        }

        const webhookId = toWebhookId(row.event_uuid);
        const logCtx = await logContextGetter.create(
            { operation: { type: 'webhook', action } },
            {
                account: { id: row.account_id, name: row.account_name },
                environment: { id: row.environment_id, name: row.environment_name },
                ...(row.event_context && { connection: row.event_context.connection, integration: row.event_context.integration }),
                meta: { webhookId, attempt: row.attempts }
            }
        );
        const span = new OtlpSpan(logCtx.operation);
        span.setAttributes({ 'nango.webhook.id': webhookId, 'nango.webhook.attempt': row.attempts });
        logCtx.attachSpan(span);

        if (row.expires_at.getTime() <= Date.now()) {
            metrics.increment(metrics.Types.WEBHOOK_DELIVERY_FAILED, 1, dimensions);
            void logCtx.error(`The delivery expired at ${row.expires_at.toISOString()} and was not sent again`);
            await logCtx.failed();
            (await webhookDeliveriesService.remove(db.knex, row)).unwrap();
            return;
        }

        const result = await this.request(row, logCtx);

        if (result.success) {
            metrics.increment(metrics.Types.WEBHOOK_OUTGOING_SUCCESS, 1, { ...dimensions, path: 'outbox' });
            metrics.increment(metrics.Types.WEBHOOK_DELIVERY_SUCCESS, 1, dimensions);
            await logCtx.success();
            (await webhookDeliveriesService.remove(db.knex, row)).unwrap();
            return;
        }

        metrics.increment(metrics.Types.WEBHOOK_OUTGOING_FAILED, 1, { ...dimensions, path: 'outbox' });
        if (!result.retry || row.next_attempt_at.getTime() > row.expires_at.getTime()) {
            metrics.increment(metrics.Types.WEBHOOK_DELIVERY_FAILED, 1, dimensions);
            void logCtx.error(
                result.retry
                    ? `The delivery failed after ${row.attempts} attempts and will not be retried`
                    : 'The delivery cannot be sent and will not be retried'
            );
            await logCtx.failed();
            (await webhookDeliveriesService.remove(db.knex, row)).unwrap();
            return;
        }

        void logCtx.warn(`Attempt ${row.attempts} failed, the next one is at ${row.next_attempt_at.toISOString()}`);
        await logCtx.failed();
        (await webhookDeliveriesService.release(db.knex, { id: row.id, attempts: row.attempts, lastStatusCode: result.statusCode })).unwrap();
    }

    private async request(row: DBWebhookDelivery, logCtx: LogContextOrigin): ReturnType<typeof deliverOnce> {
        try {
            const settings = await externalWebhookService.get(row.environment_id);
            const { url, type } = resolveTarget(row.target, settings);
            if (!url) {
                void logCtx.error(`No ${type} is set on the environment`);
                return { success: false, statusCode: null, retry: true };
            }

            const secret = (await customerKeyService.getWebhookSigningKeyForEnv(db.knex, row.environment_id)).unwrap();

            return await this.send({ url, type, eventUuid: row.event_uuid, body: row.payload, webhookType: 'auth', secret, logCtx });
        } catch (err) {
            report(new Error('webhook_delivery_request_failed', { cause: err }), { id: row.id });
            void logCtx.error('Failed to send the webhook', { error: err });
            return { success: false, statusCode: null, retry: true };
        }
    }

    private async reportQueueStats(): Promise<void> {
        const stats = await webhookDeliveriesService.getQueueStats(db.knex);
        if (stats.isErr()) {
            throw stats.error;
        }
        metrics.gauge(metrics.Types.WEBHOOK_DELIVERY_QUEUED, stats.value.total);
        metrics.gauge(metrics.Types.WEBHOOK_DELIVERY_OLDEST_DUE_SECONDS, stats.value.oldestDueSeconds);
    }
}

function resolveTarget(target: string, settings: DBExternalWebhook | null): { url: string | null; type: string } {
    if (target === 'primary') {
        return { url: settings?.primary_url ?? null, type: 'webhook url' };
    }
    if (target === 'secondary') {
        return { url: settings?.secondary_url ?? null, type: 'secondary webhook url' };
    }
    return { url: target, type: 'webhook url' };
}
