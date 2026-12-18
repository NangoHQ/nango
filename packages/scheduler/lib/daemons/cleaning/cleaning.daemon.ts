import { setTimeout } from 'node:timers/promises';

import * as debounceKeys from '../../models/debounceKeys.js';
import * as schedules from '../../models/schedules.js';
import * as tasks from '../../models/tasks.js';
import { logger } from '../../utils/logger.js';
import { SchedulerDaemon } from '../daemon.js';

import type knex from 'knex';

export class CleaningDaemon extends SchedulerDaemon {
    private readonly olderThanDays: number;

    constructor({
        db,
        abortSignal,
        tickIntervalMs,
        olderThanDays,
        onError,
        continueOnError
    }: {
        db: knex.Knex;
        abortSignal: AbortSignal;
        tickIntervalMs: number;
        olderThanDays: number;
        onError: (err: Error) => void;
        continueOnError?: boolean;
    }) {
        super({
            name: 'Cleanup',
            db,
            tickIntervalMs,
            abortSignal,
            onError,
            continueOnError
        });
        if (!Number.isInteger(olderThanDays) || olderThanDays < 0) {
            throw new Error(`CleaningDaemon: olderThanDays must be a non-negative integer, got ${String(olderThanDays)}`);
        }
        this.olderThanDays = olderThanDays;
    }

    async run(): Promise<void> {
        await this.db.transaction(async (trx) => {
            // Try to acquire a lock to prevent multiple instances from cleaning at the same time
            const res = await trx.raw<{ rows: { lock_clean: boolean }[] }>('SELECT pg_try_advisory_xact_lock(?) AS lock_clean', [5003001107]);
            const lockGranted = res?.rows.length > 0 ? res.rows[0]!.lock_clean : false;

            if (lockGranted) {
                // hard delete schedules where deletedAt is older than N days
                const deletedSchedules = await schedules.hardDeleteOlderThanNDays(trx, this.olderThanDays);
                if (deletedSchedules.isErr()) {
                    logger.error(deletedSchedules.error);
                } else if (deletedSchedules.value.length > 0) {
                    logger.info(`Hard deleted ${deletedSchedules.value.length} schedules`);
                }
                // hard delete terminated tasks older than N days unless it is the last task for an active schedule
                const deletedTasks = await tasks.hardDeleteOlderThanNDays(trx, this.olderThanDays);
                if (deletedTasks.isErr()) {
                    logger.error(deletedTasks.error);
                } else if (deletedTasks.value.length > 0) {
                    logger.info(`Hard deleted ${deletedTasks.value.length} tasks`);
                }
                const deletedDebounceKeys = await debounceKeys.hardDeleteExpired(trx);
                if (deletedDebounceKeys.isErr()) {
                    logger.error(deletedDebounceKeys.error);
                } else if (deletedDebounceKeys.value > 0) {
                    logger.info(`Hard deleted ${deletedDebounceKeys.value} debounce keys`);
                }
            } else {
                await setTimeout(1000); // wait for 1s to prevent retrying too quickly
            }
        });
    }
}
