import db from '@nangohq/database';
import { env, Err, Ok } from '@nangohq/utils';

import { NangoError, TemplateFilesUnavailableError, TemplateNotInCatalogError } from '../../utils/error.js';
import { getCatalogSyncLocation } from '../catalog/functions.js';
import remoteFileService from '../file/remote.service.js';
import { getSyncAndActionConfigByParams, getSyncAndActionConfigsBySyncNameAndConfigId } from '../sync/config/config.service.js';
import { switchActiveSyncConfig } from './utils.js';

import type { Config } from '../../models/Provider.js';
import type { Sync } from '../../models/Sync.js';
import type { LogContext } from '@nangohq/logs';
import type {
    CatalogFileLocation,
    DBEnvironment,
    DBSyncConfig,
    DBSyncConfigInsert,
    DBSyncEndpoint,
    DBSyncEndpointCreate,
    DBTeam,
    NangoSyncConfig,
    Result,
    SyncDeploymentResult
} from '@nangohq/types';

/**
 * Paths of a catalog template's files in the templates bucket. A sync uses the versioned files from its catalog entry,
 * so it gets the code this catalog was built with even if newer versions were uploaded since; null when the sync isn't
 * in the catalog. Actions use the unversioned files in the provider's folder.
 */
function templateFiles(provider: string, template: NangoSyncConfig): CatalogFileLocation | null {
    if (template.type === 'sync') {
        return getCatalogSyncLocation(provider, template.name);
    }
    const folder = `${remoteFileService.publicZeroYamlRoute}/${provider}`;
    return { js: `${folder}/build/${provider}_${template.type}s_${template.name}.cjs`, ts: `${folder}/${template.type}s/${template.name}.ts` };
}

/**
 * Deploy a template from the S3 public folder, to the database and S3
 */
export async function deployTemplate({
    environment,
    team,
    template,
    integration,
    deployInfo,
    logCtx
}: {
    environment: DBEnvironment;
    team: DBTeam;
    template: NangoSyncConfig;
    integration: Config;
    deployInfo: { integrationId: string; provider: string };
    logCtx: LogContext;
}): Promise<Result<{ result: SyncDeploymentResult; logCtx: LogContext }>> {
    const idsToMarkAsInactive: number[] = [];
    const remoteBasePath = `${env}/account/${team.id}/environment/${environment.id}`;

    const remoteBasePathConfig = `${remoteBasePath}/config/${integration.id}`;

    const exists = await getSyncAndActionConfigByParams(environment.id, template.name, integration, 'catalog');
    if (exists) {
        return Err(new NangoError('template_already_deployed'));
    }

    if (!template.json_schema) {
        void logCtx.error('Template missing json schema');
        await logCtx.failed();
        return Err(new NangoError('deploy_missing_json_schema_model'));
    }

    const version = template.version || '0.0.1';

    void logCtx.info(`Uploading ${deployInfo.integrationId} -> ${template.name}@${version}`);
    const files = templateFiles(deployInfo.provider, template);
    if (!files) {
        const error = new TemplateNotInCatalogError(template.name);
        void logCtx.error(error.message);
        await logCtx.failed();
        return Err(error);
    }

    // Copy the main js file
    const copyJs = await remoteFileService.copy({
        sourcePath: files.js,
        destinationPath: `${remoteBasePathConfig}/${template.name}-v${version}.js`,
        destinationLocalFileName: `build/${deployInfo.provider}-${template.type}s-${template.name}.cjs`
    });
    if (!copyJs) {
        const error = new TemplateFilesUnavailableError(files.js);
        void logCtx.error(error.message);
        await logCtx.failed();
        return Err(error);
    }

    // Copy the typescript source file
    const copyTs = await remoteFileService.copy({
        sourcePath: files.ts,
        destinationPath: `${remoteBasePathConfig}/${template.name}.ts`,
        destinationLocalFileName: `${deployInfo.integrationId}/${template.type}s/${template.name}.ts`
    });
    if (!copyTs) {
        const error = new TemplateFilesUnavailableError(files.ts);
        void logCtx.error(error.message);
        await logCtx.failed();
        return Err(error);
    }

    const modelsNames = [...template.returns, template.input].filter(Boolean) as string[];

    // select all active rows, not just .first(), so any duplicates left by prior races are also cleaned up.
    const oldConfigs = await getSyncAndActionConfigsBySyncNameAndConfigId(environment.id, integration.id!, template.name);
    if (oldConfigs.length > 0) {
        const ids = oldConfigs.map((oldConfig) => oldConfig.id);
        idsToMarkAsInactive.push(...ids);
    }

    const created_at = new Date();

    const toInsert: DBSyncConfigInsert = {
        created_at,
        sync_name: template.name,
        nango_config_id: integration.id!,
        file_location: copyJs,
        version,
        models: template.returns,
        active: true,
        runs: template.type === 'sync' ? template.runs! : null,
        model_schema: null,
        input: template.input || null,
        environment_id: environment.id,
        deleted: false,
        track_deletes: template.type === 'sync' ? template.track_deletes! : false,
        type: template.type!,
        auto_start: template.type === 'sync' ? !!template.auto_start : false,
        attributes: {},
        metadata: { description: template.description, scopes: template.scopes },
        source: 'catalog',
        enabled: true,
        webhook_subscriptions: null,
        models_json_schema: template.json_schema,
        sdk_version: template.sdk_version,
        features: template.features,
        updated_at: new Date(),
        sync_type: 'sync_type' in template ? template.sync_type : null
    };

    const deployResult: SyncDeploymentResult = {
        ...template,
        providerConfigKey: deployInfo.integrationId,
        ...toInsert,
        last_deployed: created_at,
        input: template.input || null,
        models: modelsNames
    };
    const now = new Date();

    try {
        // Wrap all database operations in a transaction to ensure atomicity
        await db.knex.transaction(async (trx) => {
            // Mark old configs as inactive BEFORE inserting new ones
            if (idsToMarkAsInactive.length > 0) {
                await trx.from<DBSyncConfig>('_nango_sync_configs').update({ active: false }).whereIn('id', idsToMarkAsInactive);
            }

            const syncConfigs = await trx.from<DBSyncConfig>('_nango_sync_configs').insert(toInsert).returning('*');
            if (syncConfigs.length !== 1 || !syncConfigs[0]) {
                void logCtx.error('Failed to insert');
                await logCtx.failed();
                throw new NangoError('failed_to_insert');
            }

            deployResult.id = syncConfigs[0].id;

            const endpoints: DBSyncEndpointCreate[] = template.endpoints.map((endpoint, index) => {
                return {
                    sync_config_id: deployResult.id!,
                    method: endpoint.method,
                    path: endpoint.path,
                    group_name: endpoint.group || null,
                    model: template.returns[index] || null,
                    created_at: now,
                    updated_at: now
                };
            });
            if (endpoints.length > 0) {
                await trx.from<DBSyncEndpoint>('_nango_sync_endpoints').insert(endpoints);
            }

            // Use the switchActiveSyncConfig function for each inactive config
            for (const id of idsToMarkAsInactive) {
                await switchActiveSyncConfig(id, trx);
            }
        });

        void logCtx.info('Successfully deployed');
        await logCtx.success();

        return Ok({ result: deployResult, logCtx });
    } catch (err) {
        void logCtx.error('Failed to deploy', { error: err });
        await logCtx.failed();

        return Err(new NangoError('error_creating_sync_config'));
    }
}

/**
 * Upgrade a template from any version to latest (only)
 * It will replace the existing sync config, endpoints and files
 */
export async function upgradeTemplate({
    environment,
    team,
    integration,
    syncConfig,
    template,
    logCtx
}: {
    environment: DBEnvironment;
    team: DBTeam;
    integration: Config;
    // The current sync config
    syncConfig: DBSyncConfig;
    // The new version of the template
    template: NangoSyncConfig;
    logCtx: LogContext;
}): Promise<Result<boolean | null>> {
    const { unique_key: provider_config_key, provider } = integration;
    const remoteBasePath = `${env}/account/${team.id}/environment/${environment.id}`;
    const remoteBasePathConfig = `${remoteBasePath}/config/${syncConfig.nango_config_id}`;

    void logCtx.info(`Upgrading ${syncConfig.type} -> ${syncConfig.sync_name} version ${syncConfig.version} to version ${template.version}`);
    const files = templateFiles(provider, template);
    if (!files) {
        const error = new TemplateNotInCatalogError(template.name);
        void logCtx.error(error.message);
        await logCtx.failed();
        return Err(error);
    }

    // Copy the main js file
    const copyJs = await remoteFileService.copy({
        sourcePath: files.js,
        destinationPath: `${remoteBasePathConfig}/${template.name}-v${template.version}.js`,
        destinationLocalFileName: `build/${provider}-${template.type}s-${template.name}.cjs`
    });
    if (!copyJs) {
        const error = new TemplateFilesUnavailableError(files.js);
        void logCtx.error(error.message);
        await logCtx.failed();
        return Err(error);
    }

    // Copy the typescript source file
    const copyTs = await remoteFileService.copy({
        sourcePath: files.ts,
        destinationPath: `${remoteBasePathConfig}/${template.name}.ts`,
        destinationLocalFileName: `${provider_config_key}/${template.type}s/${template.name}.ts`
    });
    if (!copyTs) {
        const error = new TemplateFilesUnavailableError(files.ts);
        void logCtx.error(error.message);
        await logCtx.failed();
        return Err(error);
    }

    const now = new Date();

    const { id, ...restWithoutId } = syncConfig;
    const flowData: DBSyncConfigInsert = {
        ...restWithoutId,
        created_at: now,
        updated_at: now,
        version: template.version!,
        file_location: copyJs,
        model_schema: null,
        metadata: template.metadata || {},
        auto_start: template.auto_start === true,
        track_deletes: template.track_deletes === true,
        models: template.returns,
        sdk_version: template.sdk_version,
        features: template.features,
        models_json_schema: template.json_schema,
        input: template.input || null,
        runs: template.type === 'sync' ? template.runs! : null
    };

    try {
        return await db.knex.transaction(async (trx) => {
            // Create the new sync config row
            const [newSyncConfig] = await trx.from<DBSyncConfig>('_nango_sync_configs').insert(flowData).returning('*');
            if (!newSyncConfig?.id) {
                return Err(new NangoError('error_creating_sync_config'));
            }

            const newSyncConfigId = newSyncConfig.id;

            // update sync_config_id in syncs table
            await trx.from<Sync>('_nango_syncs').update({ sync_config_id: newSyncConfigId }).where('sync_config_id', syncConfig.id);

            // create endpoints
            const endpoints: DBSyncEndpointCreate[] = template.endpoints.map((endpoint, index) => {
                return {
                    sync_config_id: newSyncConfigId,
                    method: endpoint.method,
                    path: endpoint.path,
                    group_name: endpoint.group || null,
                    model: template.returns[index] || null,
                    created_at: now,
                    updated_at: now
                };
            });
            if (endpoints.length > 0) {
                await trx.from<DBSyncEndpoint>('_nango_sync_endpoints').insert(endpoints);
            }

            await trx.from<DBSyncConfig>('_nango_sync_configs').update({ active: false }).whereIn('id', [syncConfig.id]);

            void logCtx.info('Successfully deployed');
            await logCtx.success();

            return Ok(true);
        });
    } catch (err) {
        void logCtx.error('Failed to upgrade', { error: err });
        await logCtx.failed();

        return Err(new NangoError('error_creating_sync_config'));
    }
}
