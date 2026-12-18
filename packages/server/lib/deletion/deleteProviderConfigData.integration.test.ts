import { beforeAll, describe, expect, it, vi } from 'vitest';

import db, { multipleMigrations } from '@nangohq/database';
import { seeders } from '@nangohq/shared';
import { getLogger, Ok } from '@nangohq/utils';

import { DeletionBudgetExceeded } from './batchDelete.js';
import { deleteProviderConfigData } from './deleteProviderConfigData.js';

import type * as serverUtils from '../utils/utils.js';
import type { BatchDeleteSharedOptions } from './batchDelete.js';

vi.mock('../utils/utils.js', async (importOriginal) => {
    const actual = await importOriginal<typeof serverUtils>();
    return {
        ...actual,
        getOrchestrator: () => ({
            deleteSyncs: () => Promise.resolve(Ok(undefined)),
            deleteFunctionSchedules: () => Promise.resolve(Ok(undefined))
        })
    };
});

const logger = getLogger('test.deletion');

describe('deleteProviderConfigData', () => {
    beforeAll(async () => {
        await multipleMigrations();
    });

    it('throws DeletionBudgetExceeded after one connection on a passed deadline, even when the batch is under the limit, and keeps the config row', async () => {
        const env = await seeders.createEnvironmentSeed();
        const integration = await seeders.createConfigSeed(env, 'github', 'github');
        await seeders.createConnectionSeed({ env, provider: 'github' });
        await seeders.createConnectionSeed({ env, provider: 'github' });

        const opts: BatchDeleteSharedOptions = { deadline: new Date(Date.now() - 1), limit: 100, logger, sleepMs: 0 };
        await expect(deleteProviderConfigData(integration, opts)).rejects.toBeInstanceOf(DeletionBudgetExceeded);

        expect(await db.knex.from('_nango_connections').where({ config_id: integration.id })).toHaveLength(1);
        expect(await db.knex.from('_nango_configs').where({ id: integration.id })).toHaveLength(1);
    });
});
