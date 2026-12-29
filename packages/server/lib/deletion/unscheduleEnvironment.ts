import db from '@nangohq/database';
import { functionInstanceService } from '@nangohq/shared';

import { getOrchestrator } from '../utils/utils.js';
import { batchDelete } from './batchDelete.js';
import { UNSCHEDULE_BATCH_SIZE } from './deleteSyncs.js';

import type { BatchDeleteSharedOptions } from './batchDelete.js';
import type { Sync } from '@nangohq/shared';
import type { DBFunctionInstance } from '@nangohq/types';

const orchestrator = getOrchestrator();

/**
 * Stops every sync and function schedule of the environment up-front, so they don't keep firing
 * until the teardown reaches their integration.
 *
 * Each batch is unscheduled, then soft-deleted. Soft-deleted rows are skipped on the next run,
 * so the teardown's continuations don't redo the work. A crash in between leaves the rows
 * active, and they get unscheduled again on the next run.
 */
export async function unscheduleEnvironment(environmentId: number, opts: BatchDeleteSharedOptions) {
    await batchDelete({
        ...opts,
        name: 'sync schedules < environment',
        limit: UNSCHEDULE_BATCH_SIZE,
        deleteFn: async () => {
            const syncs = await db.knex
                .from<Sync, Pick<Sync, 'id'>[]>('_nango_syncs')
                .select('id')
                .whereIn('sync_config_id', (sub) => {
                    sub.select('id').from('_nango_sync_configs').where({ environment_id: environmentId });
                })
                .where({ deleted: false })
                .limit(UNSCHEDULE_BATCH_SIZE);
            if (syncs.length === 0) {
                return 0;
            }

            const syncIds = syncs.map((sync) => sync.id);
            const unscheduled = await orchestrator.deleteSyncs({ syncIds, environmentId });
            if (unscheduled.isErr()) {
                throw unscheduled.error;
            }

            await db.knex.from<Sync>('_nango_syncs').whereIn('id', syncIds).update({ deleted: true, deleted_at: new Date() });

            return syncIds.length;
        }
    });

    await batchDelete({
        ...opts,
        name: 'function schedules < environment',
        limit: UNSCHEDULE_BATCH_SIZE,
        deleteFn: async () => {
            const instances = await db.knex
                .from<DBFunctionInstance, Pick<DBFunctionInstance, 'id'>[]>('function_instances')
                .select('id')
                .whereIn('function_config_id', (sub) => {
                    sub.select('id').from('function_configs').where({ environment_id: environmentId });
                })
                .whereNull('deleted_at')
                .limit(UNSCHEDULE_BATCH_SIZE);
            if (instances.length === 0) {
                return 0;
            }

            const instanceIds = instances.map((instance) => instance.id);
            const unscheduled = await orchestrator.deleteFunctionSchedules({ environmentId, instanceIds });
            if (unscheduled.isErr()) {
                throw unscheduled.error;
            }

            const softDeleted = await functionInstanceService.softDelete(db.knex, { instanceIds }, { environmentId });
            if (softDeleted.isErr()) {
                throw softDeleted.error;
            }

            return instanceIds.length;
        }
    });
}
