import tracer from 'dd-trace';
import * as cron from 'node-cron';

import db from '@nangohq/database';
import { getLocking } from '@nangohq/kvstore';
import { lambdaKeepWarmProvisionedConcurrencyMultiplier, pubsub } from '@nangohq/shared';
import { getLogger, metrics, report, useLambdaKeepWarm } from '@nangohq/utils';

import { envs } from '../env.js';

import type { Lock } from '@nangohq/kvstore';
import type { DBEnvironment, DBPlan } from '@nangohq/types';

const logger = getLogger('cron.lambdaKeepWarm');

const cronMinutes = envs.CRON_LAMBDA_KEEP_WARM_EVERY_MINUTES;

// A run can outlast the cron interval, so more than one can be active at once on this pod.
const inFlight = new Set<{ done: Promise<void>; controller: AbortController }>();

export function lambdaKeepWarmCron(): void {
    if (!useLambdaKeepWarm) {
        logger.info('Lambda keep-warm cron skipped - lambda keep-warm not enabled');
        return;
    }
    if (cronMinutes <= 0) {
        logger.info('Lambda keep-warm cron skipped - cron minutes not set');
        return;
    }

    cron.schedule(`*/${cronMinutes} * * * *`, () => {
        void startRun();
    });
}

/**
 * Runs exec() and tracks it as an in-flight run so shutdown can drain it.
 * Exported for tests; production runs go through the cron schedule.
 */
export function startRun(): Promise<void> {
    const controller = new AbortController();
    const done = (async () => {
        const start = Date.now();
        try {
            await exec({ signal: controller.signal });
        } catch (err) {
            report(new Error('cron_failed_lambda_keep_warm', { cause: err }));
        } finally {
            metrics.duration(metrics.Types.CRON_LAMBDA_KEEP_WARM, Date.now() - start);
            logger.info('✅ done');
        }
    })().catch((err: unknown) => {
        logger.error('Failed to execute lambdaKeepWarm cron job');
        report(new Error('cron_failed_lambda_keep_warm', { cause: err }));
    });

    const run = { done, controller };
    inFlight.add(run);
    void done.finally(() => inFlight.delete(run));
    return done;
}

/**
 * Called during shutdown, before the pubsub transport is disconnected.
 * Waits up to `timeoutMs` for in-flight runs to finish, then aborts any still running so they stop publishing.
 */
export async function drainLambdaKeepWarm(timeoutMs: number): Promise<void> {
    const runs = [...inFlight];
    if (runs.length === 0) {
        return;
    }
    const allDone = Promise.all(runs.map((run) => run.done)).then(() => undefined);

    logger.info('Waiting for in-flight runs to finish', { runs: runs.length, timeoutMs });
    if (await settlesWithin(allDone, timeoutMs)) {
        return;
    }

    logger.warning('In-flight runs did not finish in time, aborting', { runs: runs.length, timeoutMs });
    runs.forEach((run) => run.controller.abort());
    // Each loop stops after its current publish; don't let a hung publish block shutdown.
    await settlesWithin(allDone, 1000);
}

async function settlesWithin(promise: Promise<void>, ms: number): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), ms);
    });
    try {
        return await Promise.race([promise.then(() => true as const), timeout]);
    } finally {
        clearTimeout(timer);
    }
}

export async function exec({ signal }: { signal?: AbortSignal } = {}): Promise<void> {
    const locking = await getLocking();

    await tracer.trace<Promise<void>>('nango.server.cron.lambdaKeepWarm', async (span) => {
        let lock: Lock | undefined;
        try {
            logger.info('Starting');

            const ttlMs = envs.CRON_LAMBDA_KEEP_WARM_EVERY_MINUTES * 60 * 1000;
            const lockKey = 'lock:lambdaKeepWarm:cron';

            try {
                lock = await locking.acquire(lockKey, ttlMs);
            } catch {
                logger.info('Could not acquire lock, skipping');
                return;
            }

            // Free plans are only kept warm while the account is new and can use custom code, or while one of the environment's connections recently ran a function.
            // Accounts without custom code can still run catalog templates, so a recent execution keeps them warm too.
            const createdAfter = new Date(Date.now() - envs.LAMBDA_KEEP_WARM_ACCOUNT_AGE_MS);
            const executedAfter = new Date(Date.now() - envs.LAMBDA_KEEP_WARM_EXECUTION_WINDOW_MS);

            const rows = await db.readOnly
                .select<{ account_id: number; id: number; plan_name: DBPlan['name']; is_production: DBEnvironment['is_production'] }[]>(
                    '_nango_environments.account_id',
                    '_nango_environments.id',
                    'plans.name as plan_name',
                    '_nango_environments.is_production'
                )
                .from<DBEnvironment>('_nango_environments')
                .join('plans', 'plans.account_id', '_nango_environments.account_id')
                .join('_nango_accounts', '_nango_accounts.id', '_nango_environments.account_id')
                .where('_nango_environments.deleted', false)
                .where('plans.lambda_tenant_isolation', true)
                .where((b) => {
                    b.whereNot('plans.name', 'free').orWhere((b2) => {
                        b2.where('plans.name', 'free').where((b3) => {
                            b3.where((b4) => {
                                b4.where('_nango_accounts.created_at', '>', createdAfter).where('plans.can_use_custom_code', true);
                            }).orWhereExists(
                                db.readOnly
                                    .select(db.readOnly.raw('1'))
                                    .from('_nango_connections as c')
                                    .whereRaw('c.environment_id = _nango_environments.id')
                                    .whereNull('c.deleted_at')
                                    .where('c.last_execution_at', '>', executedAfter)
                            );
                        });
                    });
                });

            for (const [i, row] of rows.entries()) {
                if (signal?.aborted) {
                    logger.warning('Aborted, skipping remaining environments', { published: i, skipped: rows.length - i });
                    span.setTag('aborted', true);
                    break;
                }
                const res = await pubsub.publisher.publish({
                    subject: 'lambda_keep_warm',
                    type: 'lambda_keep_warm.invoke',
                    payload: {
                        accountId: row.account_id,
                        environmentId: row.id,
                        provisionedConcurrency: lambdaKeepWarmProvisionedConcurrencyMultiplier(row.plan_name, row.is_production)
                    }
                });
                if (res.isErr()) {
                    report(new Error('lambda_keep_warm_publish_failed', { cause: res.error }), {
                        accountId: row.account_id,
                        environmentId: row.id
                    });
                }
            }
        } catch (err) {
            report(new Error('cron_failed_lambda_keep_warm', { cause: err }));
            span.setTag('error', err);
        } finally {
            if (lock) {
                try {
                    await locking.release(lock);
                } catch (err) {
                    logger.error('Error releasing lock', { lock: lock.key, error: err });
                }
            }
        }
    });
}
