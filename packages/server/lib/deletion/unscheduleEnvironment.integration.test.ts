import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';
import { functionConfigService, functionInstanceService, seeders } from '@nangohq/shared';
import { Err, getLogger, Ok } from '@nangohq/utils';

import { unscheduleEnvironment } from './unscheduleEnvironment.js';

import type * as serverUtils from '../utils/utils.js';
import type { BatchDeleteSharedOptions } from './batchDelete.js';
import type { DBEnvironment, DBFunctionConfigVersion } from '@nangohq/types';

const orchestrator = vi.hoisted(() => ({
    deleteSyncs: vi.fn(),
    deleteFunctionSchedules: vi.fn()
}));

vi.mock('../utils/utils.js', async (importOriginal) => {
    const actual = await importOriginal<typeof serverUtils>();
    return { ...actual, getOrchestrator: () => orchestrator };
});

const logger = getLogger('test.deletion');
const opts: BatchDeleteSharedOptions = { deadline: new Date(Date.now() + 60_000), limit: 100, logger, sleepMs: 0 };

function functionVersion(): Omit<DBFunctionConfigVersion, 'id' | 'function_config_id' | 'created_at' | 'updated_at' | 'deleted_at'> {
    return {
        description: 'Function',
        tags: {},
        file_location: 'dev/functions/test/v1.js',
        version: 'v1',
        source: 'repo',
        trigger: { kind: 'none' },
        requires: { connection: true, outbound: false, invoke: false },
        capabilities: { usesRecords: false, usesOutbound: false, usesCheckpoints: false, usesMetadata: false, usesInvoke: false },
        limits: { concurrency: { perConnection: 'max' } },
        input_schema_ref: null,
        output_schema_ref: null,
        model_schema_refs: [],
        metadata_schema_ref: null,
        checkpoint_schema_ref: null,
        json_schema: { type: 'object' }
    };
}

async function seedScheduledEnvironment(env: DBEnvironment) {
    const integration = await seeders.createConfigSeed(env, `github-${env.id}`, 'github');
    if (!integration.id) {
        throw new Error('failed_to_seed_integration');
    }
    const connection = await seeders.createConnectionSeed({ env, provider: integration.unique_key });
    const { sync } = await seeders.createSyncSeeds({
        connectionId: connection.id,
        environment_id: env.id,
        nango_config_id: integration.id,
        sync_name: 'scheduled-sync',
        type: 'sync'
    });

    const [fn] = (
        await functionConfigService.upsert(db.knex, [
            { environmentId: env.id, integrationId: integration.unique_key, name: 'scheduledFn', version: functionVersion() }
        ])
    ).unwrap();
    if (!fn) {
        throw new Error('failed_to_seed_function_config');
    }
    const [instance] = (
        await functionInstanceService.upsert(db.knex, [
            { nango_connection_id: connection.id, function_config_id: fn.config.id, name: 'scheduledFn', variant: 'base', frequency: null }
        ])
    ).unwrap();
    if (!instance) {
        throw new Error('failed_to_seed_function_instance');
    }

    return { syncId: sync.id, instanceId: instance.id };
}

const syncDeleted = async (id: string) => {
    const row = await db.knex.from('_nango_syncs').where({ id }).first<{ deleted: boolean } | undefined>();
    return row?.deleted;
};
const instanceDeleted = async (id: number) => {
    const row = await db.knex.from('function_instances').where({ id }).first<{ deleted_at: Date | null } | undefined>();
    return row ? row.deleted_at !== null : undefined;
};

describe('unscheduleEnvironment', () => {
    beforeAll(async () => {
        await multipleMigrations();
    });

    beforeEach(() => {
        orchestrator.deleteSyncs.mockReset().mockResolvedValue(Ok(undefined));
        orchestrator.deleteFunctionSchedules.mockReset().mockResolvedValue(Ok(undefined));
    });

    it('unschedules and soft-deletes only the target environment syncs and function instances', async () => {
        const env = await seeders.createEnvironmentSeed();
        const otherEnv = await seeders.createEnvironmentSeed();
        const target = await seedScheduledEnvironment(env);
        const other = await seedScheduledEnvironment(otherEnv);

        await unscheduleEnvironment(env.id, opts);

        expect(orchestrator.deleteSyncs).toHaveBeenCalledExactlyOnceWith({ syncIds: [target.syncId], environmentId: env.id });
        expect(orchestrator.deleteFunctionSchedules).toHaveBeenCalledExactlyOnceWith({ environmentId: env.id, instanceIds: [target.instanceId] });
        expect(await syncDeleted(target.syncId)).toBe(true);
        expect(await instanceDeleted(target.instanceId)).toBe(true);
        expect(await syncDeleted(other.syncId)).toBe(false);
        expect(await instanceDeleted(other.instanceId)).toBe(false);
    });

    it('skips already unscheduled rows on later runs', async () => {
        const env = await seeders.createEnvironmentSeed();
        await seedScheduledEnvironment(env);

        await unscheduleEnvironment(env.id, opts);
        orchestrator.deleteSyncs.mockClear();
        orchestrator.deleteFunctionSchedules.mockClear();

        await unscheduleEnvironment(env.id, opts);

        expect(orchestrator.deleteSyncs).not.toHaveBeenCalled();
        expect(orchestrator.deleteFunctionSchedules).not.toHaveBeenCalled();
    });

    it('leaves syncs active when unscheduling fails, so the next run retries them', async () => {
        const env = await seeders.createEnvironmentSeed();
        const target = await seedScheduledEnvironment(env);
        orchestrator.deleteSyncs.mockResolvedValue(Err(new Error('orchestrator_unavailable')));

        await expect(unscheduleEnvironment(env.id, opts)).rejects.toThrow('orchestrator_unavailable');

        expect(await syncDeleted(target.syncId)).toBe(false);
        expect(await instanceDeleted(target.instanceId)).toBe(false);
    });
});
