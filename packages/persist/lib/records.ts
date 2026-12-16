import tracer from 'dd-trace';

import { logContextGetter } from '@nangohq/logs';
import { format as recordsFormatter, records as recordsService } from '@nangohq/records';
import { connectionService, errorManager, ErrorSourceEnum, getSyncConfigByJobId, LogActionEnum, updateSyncJobResult } from '@nangohq/shared';
import { Err, metrics, Ok, stringifyError } from '@nangohq/utils';

import { logger } from './logger.js';
import { pubsub } from './pubsub.js';
import { KeyedWriteQueue } from './writeQueue.js';

import type { FormattedRecord, UnencryptedRecordData, UpsertSummary } from '@nangohq/records';
import type { DBEnvironment, DBPlan, MergingStrategy } from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type { Span } from 'dd-trace';

export type PersistType = 'save' | 'delete' | 'update';
export const recordsPath = '/environment/:environmentId/connection/:nangoConnectionId/sync/:syncId/job/:syncJobId/records';

// A timed out write fails with a 500, which the runner's persist client retries with backoff.
const WRITE_QUEUE_MAX_WAIT_MS = 30_000;
const writeQueue = new KeyedWriteQueue(WRITE_QUEUE_MAX_WAIT_MS, (depth) => metrics.distribution(metrics.Types.PERSIST_WRITE_QUEUE_DEPTH, depth));

export async function persistRecords({
    persistType,
    accountId,
    environment,
    connectionId,
    providerConfigKey,
    syncId,
    syncJobId,
    model,
    records,
    activityLogId,
    merging = { strategy: 'override' },
    plan
}: {
    persistType: PersistType;
    accountId: number;
    environment: Pick<DBEnvironment, 'id' | 'name'>;
    connectionId: number;
    providerConfigKey: string;
    syncId: string;
    syncJobId: number;
    model: string;
    records: Record<string, any>[];
    activityLogId: string;
    merging?: MergingStrategy;
    plan: Pick<DBPlan, 'records_store'> | null;
}): Promise<Result<MergingStrategy>> {
    const active = tracer.scope().active();
    const span = tracer.startSpan('persistRecords', {
        childOf: active as Span,
        tags: {
            persistType,
            environmentId: environment.id,
            providerConfigKey,
            syncId,
            syncJobId,
            model,
            activityLogId
        }
    });

    const logCtx = logContextGetter.getStateLess({ id: String(activityLogId), accountId });

    const connection = await connectionService.getConnectionById(connectionId);
    if (!connection) {
        const err = new Error(`Connection ${connectionId} not found`);
        void logCtx.error('Connection not found', { error: err, persistType });
        span.setTag('error', err).finish();
        return Err(err);
    }

    let persistFunction: (records: FormattedRecord[]) => Promise<Result<UpsertSummary>>;
    let softDelete: boolean;
    switch (persistType) {
        case 'save':
            softDelete = false;
            persistFunction = async (records: FormattedRecord[]) =>
                recordsService.upsert({ records, connectionId, environmentId: environment.id, model, softDelete, merging, plan });
            break;
        case 'delete':
            softDelete = true;
            persistFunction = async (records: FormattedRecord[]) =>
                recordsService.upsert({ records, connectionId, environmentId: environment.id, model, softDelete, merging, plan });
            break;
        case 'update':
            softDelete = false;
            persistFunction = async (records: FormattedRecord[]) => {
                return recordsService.update({ records, environmentId: environment.id, connectionId, model, merging, plan });
            };
            break;
    }

    const recordsData = records as UnencryptedRecordData[];
    const formatting = recordsFormatter.formatRecords({
        data: recordsData,
        connectionId,
        model,
        syncId,
        syncJobId,
        softDelete
    });

    if (formatting.isErr()) {
        void logCtx.error('Failed to persist records', { error: formatting.error, persistType });
        const err = new Error(`Failed to ${persistType} records ${activityLogId}`);

        span.setTag('error', err).finish();
        return Err(err);
    }

    const baseModel = model.split('::')[0] || model;
    const syncConfig = await getSyncConfigByJobId(syncJobId);
    if (syncConfig && !syncConfig.models.includes(baseModel)) {
        const err = new Error(`The model '${baseModel}' is not included in the declared sync models: ${syncConfig.models.join(', ')}.`);
        void logCtx.error(`The model '${baseModel}' is not included in the declared sync models`);

        span.setTag('error', err).finish();
        return Err(err);
    }

    const queued = await writeQueue.run(`${connectionId}:${model}`, () => persistFunction(formatting.value));
    if (queued.isOk()) {
        metrics.duration(metrics.Types.PERSIST_WRITE_QUEUE_WAIT_MS, queued.value.waitMs);
    } else {
        metrics.increment(metrics.Types.PERSIST_WRITE_QUEUE_TIMEOUT);
    }
    const persistResult: Result<UpsertSummary> = queued.isOk() ? queued.value.value : Err(queued.error);
    if (persistResult.isOk()) {
        const summary = persistResult.value;
        const updatedResults = {
            [baseModel]: {
                added: summary.addedKeys.length,
                updated: summary.updatedKeys.length,
                deleted: summary.deletedKeys?.length || 0
            }
        };
        for (const nonUniqueKey of summary.nonUniqueKeys) {
            void logCtx.error(`Found duplicate key '${nonUniqueKey}' for model ${baseModel}. The record was ignored.`);
        }

        await updateSyncJobResult(syncJobId, updatedResults, baseModel);

        const allModifiedKeys = new Set([...summary.addedKeys, ...summary.updatedKeys, ...(summary.deletedKeys || [])]);
        const total = allModifiedKeys.size + summary.unchangedKeys.length;

        void logCtx.info(
            `Successfully batch ${persistType}d ${total} record${total > 1 ? 's' : ''} (${allModifiedKeys.size} modified) for model ${baseModel} `,
            { persistType },
            {
                persistResults: {
                    model: baseModel,
                    added: summary.addedKeys.length,
                    updated: summary.updatedKeys.length,
                    deleted: summary.deletedKeys?.length || 0,
                    unchanged: summary.unchangedKeys.length,

                    addedKeys: summary.addedKeys,
                    updatedKeys: summary.updatedKeys,
                    deleteKeys: summary.deletedKeys || [],
                    unchangedKeys: [] // TODO: reup summary.unchangedKeys
                }
            }
        );

        const mar = new Set(summary.activatedKeys).size;

        if (mar > 0) {
            void pubsub.publisher.publish({
                subject: 'usage',
                type: 'usage.monthly_active_records',
                payload: {
                    value: mar,
                    properties: {
                        accountId,
                        environmentId: environment.id,
                        environmentName: environment.name,
                        integrationId: providerConfigKey,
                        connectionId: connection.connection_id,
                        syncId,
                        model
                    }
                }
            });
        }

        const delta = summary.addedKeys.length - (summary.deletedKeys?.length || 0);
        if (delta !== 0) {
            void pubsub.publisher.publish({
                subject: 'usage',
                type: 'usage.records',
                payload: {
                    value: delta,
                    properties: {
                        accountId,
                        environmentId: environment.id,
                        environmentName: environment.name,
                        integrationId: providerConfigKey,
                        connectionId: connection.connection_id,
                        syncId,
                        model
                    }
                }
            });
        }

        // Datadog metrics
        let recordsSizeInBytes = 0;
        let modifiedRecordsSizeInBytes = 0;
        try {
            recordsSizeInBytes = Buffer.byteLength(JSON.stringify(records), 'utf8');
            modifiedRecordsSizeInBytes = recordsData.reduce((acc, record) => {
                if (allModifiedKeys.has(record.id)) {
                    return acc + Buffer.byteLength(JSON.stringify(record), 'utf8');
                }
                return acc;
            }, 0);
        } catch (err) {
            logger.warning('Failed to calculate record sizes in bytes', {
                environmentId: environment.id,
                connectionId,
                syncId,
                model,
                error: stringifyError(err)
            });
        }
        metrics.increment(metrics.Types.MONTHLY_ACTIVE_RECORDS_COUNT, mar, { accountId });
        metrics.increment(metrics.Types.PERSIST_RECORDS_COUNT, records.length);
        metrics.increment(metrics.Types.PERSIST_RECORDS_MODIFIED_COUNT, allModifiedKeys.size);
        metrics.increment(metrics.Types.PERSIST_RECORDS_MODIFIED_SIZE_IN_BYTES, modifiedRecordsSizeInBytes);
        metrics.increment(metrics.Types.PERSIST_RECORDS_SIZE_IN_BYTES, recordsSizeInBytes, { accountId });

        span.addTags({
            'records.in.count': records.length,
            'records.in.sizeInBytes': recordsSizeInBytes,
            'records.modified.count': allModifiedKeys.size,
            'records.modified.sizeInBytes': modifiedRecordsSizeInBytes
        });
        span.finish();

        return Ok(persistResult.value.nextMerging);
    } else {
        void logCtx.error('Failed to persist records', { error: persistResult.error, persistType });

        errorManager.report(`There was an issue with the batch${persistType}. ${stringifyError(persistResult.error)}`, {
            environmentId: environment.id,
            source: ErrorSourceEnum.CUSTOMER,
            operation: LogActionEnum.SYNC,
            metadata: {
                connectionId,
                providerConfigKey: providerConfigKey,
                syncId: syncId,
                syncJobId: syncJobId
            }
        });
        span.setTag('error', persistResult.error).finish();
        return Err(persistResult.error);
    }
}
