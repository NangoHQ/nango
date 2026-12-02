import { describe, expect, it } from 'vitest';

import { NangoError } from './error.js';

describe('NangoError', () => {
    it.each(['plan_not_found', 'error_updating_sync_schedule_frequency'])('keeps %s as its code', (type) => {
        const err = new NangoError(type);

        expect(err.type).toBe(type);
        expect(err.status).toBe(500);
    });
});
