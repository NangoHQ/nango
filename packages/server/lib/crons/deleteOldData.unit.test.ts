import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as batchDeleteModule from '../deletion/batchDelete.js';

const batchDelete = vi.hoisted(() => vi.fn());
const release = vi.hoisted(() => vi.fn());

vi.mock('@nangohq/kvstore', () => ({
    getLocking: () => Promise.resolve({ acquire: () => Promise.resolve({ key: 'lock:deleteOldData:cron' }), release })
}));

vi.mock('../deletion/batchDelete.js', async (importOriginal) => {
    const actual = await importOriginal<typeof batchDeleteModule>();
    return { ...actual, batchDelete };
});

const { DeletionBudgetExceeded } = await import('../deletion/batchDelete.js');
const { exec } = await import('./deleteOldData.js');

describe('deleteOldData exec', () => {
    beforeEach(() => {
        batchDelete.mockReset();
        release.mockReset().mockResolvedValue(undefined);
    });

    it('stops quietly when the time budget is reached', async () => {
        batchDelete.mockRejectedValueOnce(new DeletionBudgetExceeded());

        await expect(exec()).resolves.toBeUndefined();

        expect(batchDelete).toHaveBeenCalledOnce();
        expect(release).toHaveBeenCalledOnce();
    });

    it('rethrows any other error', async () => {
        batchDelete.mockRejectedValueOnce(new Error('db_down'));

        await expect(exec()).rejects.toThrow('db_down');

        expect(release).toHaveBeenCalledOnce();
    });
});
