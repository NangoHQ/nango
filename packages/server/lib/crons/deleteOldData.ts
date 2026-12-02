import tracer from 'dd-trace';
import * as cron from 'node-cron';

import db from '@nangohq/database';
import { deleteExpiredPrivateKeys } from '@nangohq/keystore';
import { getLocking } from '@nangohq/kvstore';
import { deleteExpiredOAuthArtifacts } from '@nangohq/oauth-server';
import { deleteFunctionAsyncJobsOlderThan } from '@nangohq/sandbox';
import {
    configService,
    connectionService,
    deleteExpiredInvitations,
    deleteJobsByDate,
    environmentService,
    functionConfigService,
    getSoftDeletedSyncConfig,
    getSoftDeletedSyncs
} from '@nangohq/shared';
import { getLogger, metrics, report } from '@nangohq/utils';

import { batchDelete, DeletionBudgetExceeded } from '../deletion/batchDelete.js';
import { deleteConnectionData } from '../deletion/deleteConnectionData.js';
import { deleteEnvironmentData } from '../deletion/deleteEnvironmentData.js';
import { deleteFunctionConfigData } from '../deletion/deleteFunctionConfigData.js';
import { deleteProviderConfigData } from '../deletion/deleteProviderConfigData.js';
import { deleteSyncConfigData } from '../deletion/deleteSyncConfigData.js';
import { deleteSyncs } from '../deletion/deleteSyncs.js';
import { envs } from '../env.js';
import { deleteEndedSessionsData, expireAgentSessions } from '../services/agentSession.service.js';
import { deleteExpiredConnectSession } from '../services/connectSession.service.js';
import oauthSessionService from '../services/oauth-session.service.js';

import type { BatchDeleteSharedOptions } from '../deletion/batchDelete.js';
import type { Lock } from '@nangohq/kvstore';

const logger = getLogger('cron.deleteOldData');

const cronMinutes = envs.CRON_DELETE_OLD_DATA_EVERY_MIN;

const limit = envs.CRON_DELETE_OLD_JOBS_LIMIT;
const deleteJobsOlderThan = envs.CRON_DELETE_OLD_JOBS_MAX_DAYS;
const deleteSyncsLimit = envs.CRON_DELETE_OLD_SYNCS_LIMIT;

const deleteConnectionSessionOlderThan = envs.CRON_DELETE_OLD_CONNECT_SESSION_MAX_DAYS;
const deletePrivateKeysOlderThan = envs.CRON_DELETE_OLD_PRIVATE_KEYS_MAX_DAYS;
const deleteOauthSessionOlderThan = envs.CRON_DELETE_OLD_OAUTH_SESSION_MAX_DAYS;
const deleteInvitationsOlderThan = envs.CRON_DELETE_OLD_INVITATIONS_MAX_DAYS;
const deleteSyncsOlderThan = envs.CRON_DELETE_OLD_SYNCS_MAX_DAYS;
const deleteConfigsOlderThan = envs.CRON_DELETE_OLD_CONFIGS_MAX_DAYS;
const deleteSyncConfigsOlderThan = envs.CRON_DELETE_OLD_SYNC_CONFIGS_MAX_DAYS;
const deleteFunctionConfigsOlderThan = envs.CRON_DELETE_OLD_FUNCTION_CONFIGS_MAX_DAYS;
const deleteConnectionsOlderThan = envs.CRON_DELETE_OLD_CONNECTIONS_MAX_DAYS;
const deleteEnvironmentsOlderThan = envs.CRON_DELETE_OLD_ENVIRONMENTS_MAX_DAYS;
const deleteFunctionAsyncJobsOlderThanDays = 14;

export function deleteOldData(): void {
    if (envs.CRON_DELETE_OLD_DATA_EVERY_MIN <= 0) {
        return;
    }

    cron.schedule(
        `*/${cronMinutes} * * * *`,
        // eslint-disable-next-line @typescript-eslint/no-misused-promises
        async () => {
            const start = Date.now();
            try {
                await tracer.trace<Promise<void>>('nango.server.cron.deleteOldData', async () => {
                    await exec();
                });

                logger.info('✅ done');
            } catch (err) {
                report(new Error('cron_failed_to_hard_delete_old_data', { cause: err }));
            }
            metrics.duration(metrics.Types.JOBS_DELETE_OLD_DATA, Date.now() - start);
        }
    );
}

export async function exec(): Promise<void> {
    const locking = await getLocking();

    logger.info(`Starting`);

    const ttlMs = cronMinutes * 60 * 1000 - 1000;
    const lockKey = `lock:deleteOldData:cron`;
    const deadline = new Date(Date.now() + ttlMs);
    let lock: Lock | undefined;
    try {
        try {
            lock = await locking.acquire(lockKey, ttlMs);
        } catch (err) {
            logger.info(`Could not acquire lock, skipping`, err);
            return;
        }

        const opts: BatchDeleteSharedOptions = {
            deadline,
            limit,
            logger
        };

        // Delete jobs
        await batchDelete({
            ...opts,
            name: 'jobs',
            deleteFn: async () => await deleteJobsByDate({ olderThan: deleteJobsOlderThan, limit })
        });

        // Delete connect session
        await batchDelete({
            ...opts,
            name: 'connect session',
            deleteFn: async () => await deleteExpiredConnectSession(db.knex, { olderThan: deleteConnectionSessionOlderThan, limit })
        });

        // Expire agent sessions
        await batchDelete({
            ...opts,
            name: 'expired agent sessions',
            deleteFn: async () => await expireAgentSessions(db.knex, { limit })
        });

        await batchDelete({
            ...opts,
            name: 'ended agent session data',
            deleteFn: async () => await deleteEndedSessionsData({ limit, deadline })
        });

        // Delete private keys
        await batchDelete({
            ...opts,
            name: 'private keys',
            deleteFn: async () => await deleteExpiredPrivateKeys(db.knex, { olderThan: deletePrivateKeysOlderThan, limit })
        });

        // Delete oauth sessions
        await batchDelete({
            ...opts,
            name: 'oauth sessions',
            deleteFn: async () => await oauthSessionService.deleteExpiredSessions({ limit, olderThan: deleteOauthSessionOlderThan })
        });

        await batchDelete({
            ...opts,
            name: 'oauth server artifacts',
            deleteFn: async () => await deleteExpiredOAuthArtifacts(db.knex, limit)
        });

        // Delete invitations
        await batchDelete({
            ...opts,
            name: 'invitations',
            deleteFn: async () => await deleteExpiredInvitations({ limit, olderThan: deleteInvitationsOlderThan })
        });

        await batchDelete({
            ...opts,
            name: 'function async jobs',
            deleteFn: async () => await deleteFunctionAsyncJobsOlderThan({ olderThanDays: deleteFunctionAsyncJobsOlderThanDays, limit })
        });

        // Delete syncs and all associated data
        await batchDelete({
            ...opts,
            name: 'sync',
            deleteFn: async () => {
                const syncs = await getSoftDeletedSyncs({ limit: deleteSyncsLimit, olderThan: deleteSyncsOlderThan });
                if (syncs.isErr()) {
                    throw syncs.error;
                }
                // null environmentId when the config is already gone → unschedule and records are skipped.
                await deleteSyncs(
                    syncs.value.map(({ sync, syncConfig }) => ({
                        id: sync.id,
                        nangoConnectionId: sync.nango_connection_id,
                        environmentId: syncConfig?.environment_id ?? null,
                        models: syncConfig?.models ?? [],
                        variant: sync.variant
                    })),
                    opts
                );

                return syncs.value.length;
            }
        });

        // Delete integrations and all associated data
        await batchDelete({
            ...opts,
            name: 'integration',
            deleteFn: async () => {
                const integrations = await configService.getSoftDeleted({ limit, olderThan: deleteConfigsOlderThan });
                for (const integration of integrations) {
                    await deleteProviderConfigData(integration, opts);
                }

                return integrations.length;
            }
        });

        // Delete sync configs and all associated data
        await batchDelete({
            ...opts,
            name: 'sync configs',
            deleteFn: async () => {
                const syncsConfigs = await getSoftDeletedSyncConfig({ limit, olderThan: deleteSyncConfigsOlderThan });

                for (const syncConfig of syncsConfigs) {
                    await deleteSyncConfigData({ syncConfigId: syncConfig.id, environmentId: syncConfig.environment_id, models: syncConfig.models }, opts);
                }

                return syncsConfigs.length;
            }
        });

        await batchDelete({
            ...opts,
            name: 'function configs',
            deleteFn: async () => {
                const functionConfigs = await functionConfigService.getSoftDeleted(db.knex, {
                    olderThanDays: deleteFunctionConfigsOlderThan,
                    limit
                });
                if (functionConfigs.isErr()) {
                    throw functionConfigs.error;
                }

                for (const functionConfig of functionConfigs.value) {
                    await deleteFunctionConfigData(functionConfig, opts);
                }

                return functionConfigs.value.length;
            }
        });

        // Delete connections and all associated data
        await batchDelete({
            ...opts,
            name: 'connections',
            deleteFn: async () => {
                const connections = await connectionService.getSoftDeleted({ limit, olderThan: deleteConnectionsOlderThan });

                for (const connection of connections) {
                    await deleteConnectionData(connection, opts);
                }

                return connections.length;
            }
        });

        await batchDelete({
            ...opts,
            name: 'environments',
            deleteFn: async () => {
                const environments = await environmentService.getSoftDeleted({ limit, olderThan: deleteEnvironmentsOlderThan });

                for (const environment of environments) {
                    await deleteEnvironmentData(environment, opts);
                }

                return environments.length;
            }
        });
    } catch (err) {
        if (err instanceof DeletionBudgetExceeded) {
            logger.info('Time budget reached, resuming on next run');
            return;
        }
        throw err;
    } finally {
        if (lock) {
            try {
                await locking.release(lock);
            } catch (err) {
                logger.error('Error releasing lock', { lock: lock.key, error: err });
            }
        }
    }
}
