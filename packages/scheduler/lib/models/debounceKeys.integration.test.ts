import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getTestDbClient } from '../db/helpers.test.js';
import { DEBOUNCE_KEYS_TABLE, hardDeleteExpired } from './debounceKeys.js';

import type { DBDebounceKey } from './debounceKeys.js';

describe('Debounce keys', () => {
    const dbClient = getTestDbClient('scheduler_debounce_keys');
    const db = dbClient.db;
    beforeEach(async () => {
        await dbClient.migrate();
    });

    afterEach(async () => {
        await dbClient.clearDatabase();
    });

    afterAll(async () => {
        await dbClient.destroy();
    });

    it('should hard delete only the keys whose TTL has passed', async () => {
        const taskId = '00000000-0000-0000-0000-000000000000';
        await db.from<DBDebounceKey>(DEBOUNCE_KEYS_TABLE).insert([
            { key: 'expired', task_id: taskId, expires_at: new Date(Date.now() - 60_000) },
            { key: 'live', task_id: taskId, expires_at: new Date(Date.now() + 60_000) }
        ]);

        const deleted = (await hardDeleteExpired(db)).unwrap();

        expect(deleted).toBe(1);
        const remaining = await db.from<DBDebounceKey>(DEBOUNCE_KEYS_TABLE).select('key');
        expect(remaining).toStrictEqual([{ key: 'live' }]);
    });

    it('should skip an expired key that a claim has locked', async () => {
        const taskId = '00000000-0000-0000-0000-000000000000';
        await db.from<DBDebounceKey>(DEBOUNCE_KEYS_TABLE).insert([
            { key: 'expired', task_id: taskId, expires_at: new Date(Date.now() - 60_000) },
            { key: 'locked', task_id: taskId, expires_at: new Date(Date.now() - 60_000) }
        ]);
        const claim = await db.transaction();
        try {
            await claim.from(DEBOUNCE_KEYS_TABLE).where('key', 'locked').forUpdate();

            const deleted = (await hardDeleteExpired(db)).unwrap();

            expect(deleted).toBe(1);
            const remaining = await db.from<DBDebounceKey>(DEBOUNCE_KEYS_TABLE).select('key');
            expect(remaining).toStrictEqual([{ key: 'locked' }]);
        } finally {
            await claim.rollback();
        }
    });
});
