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

    it('should hard delete only the keys whose TTL passed more than 15 minutes ago', async () => {
        const taskId = '00000000-0000-0000-0000-000000000000';
        const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
        await db.from<DBDebounceKey>(DEBOUNCE_KEYS_TABLE).insert([
            { key: 'expired 16 minutes ago', task_id: taskId, expires_at: minutesAgo(16) },
            { key: 'expired 14 minutes ago', task_id: taskId, expires_at: minutesAgo(14) },
            { key: 'live', task_id: taskId, expires_at: minutesAgo(-1) }
        ]);

        const deleted = (await hardDeleteExpired(db)).unwrap();

        expect(deleted).toBe(1);
        const remaining = await db.from<DBDebounceKey>(DEBOUNCE_KEYS_TABLE).select('key').orderBy('key');
        expect(remaining).toStrictEqual([{ key: 'expired 14 minutes ago' }, { key: 'live' }]);
    });
});
