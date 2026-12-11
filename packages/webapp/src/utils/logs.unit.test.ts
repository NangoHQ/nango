import { describe, expect, it } from 'vitest';

import { expandLogsTypes, getLogsUrl } from './logs.js';

describe('expandLogsTypes', () => {
    it.each(['tool', 'tool:call'] as const)('includes legacy actions when filtering by %s', (type) => {
        expect(expandLogsTypes([type])).toEqual([type, 'action:run']);
    });

    it('preserves other filters and avoids duplicate action filters', () => {
        expect(expandLogsTypes(['sync', 'tool', 'action:run'])).toEqual(['sync', 'tool', 'action:run']);
        expect(expandLogsTypes(['all'])).toEqual(['all']);
        expect(expandLogsTypes(['action'])).toEqual(['action']);
    });
});

describe('getLogsUrl', () => {
    it('links a day as a fixed range', () => {
        const day = new Date(2026, 10, 14, 10, 23, 45);
        const url = getLogsUrl({ env: 'dev', day });
        expect(url).toContain(`from=${new Date(2026, 10, 14).getTime()}`);
        expect(url).toContain(`to=${new Date(2026, 10, 15).getTime()}`);
        expect(url).not.toContain('live=');
    });

    it('accepts a day serialized as a string', () => {
        const day = new Date(2026, 10, 14, 10, 23, 45);
        const url = getLogsUrl({ env: 'dev', day: day.toISOString() as unknown as Date });
        expect(url).toContain(`from=${new Date(2026, 10, 14).getTime()}`);
    });

    it('links an explicit range', () => {
        const from = new Date(Date.UTC(2026, 10, 28));
        const to = new Date(Date.UTC(2026, 11, 12));
        const url = getLogsUrl({ env: 'dev', from, to });
        expect(url).toContain(`from=${from.getTime()}`);
        expect(url).toContain(`to=${to.getTime()}`);
        expect(url).not.toContain('live=');
    });

    it('marks a link without a day as paused unless live', () => {
        expect(getLogsUrl({ env: 'dev' })).toContain('live=false');
        expect(getLogsUrl({ env: 'dev', live: true })).not.toContain('live=');
    });

    it('omits undefined and null filter values', () => {
        const url = getLogsUrl({ env: 'dev', connections: undefined, types: null as any });
        expect(url).not.toContain('connections=');
        expect(url).not.toContain('types=');
    });

    it('omits empty string filter values', () => {
        const url = getLogsUrl({ env: 'dev', connections: '', integrations: '' });
        expect(url).not.toContain('connections=');
        expect(url).not.toContain('integrations=');
    });

    it('omits arrays of empty strings', () => {
        const url = getLogsUrl({ env: 'dev', types: ['', ''] as any });
        expect(url).not.toContain('types=');
    });

    it('filters empty strings out of mixed arrays', () => {
        const url = getLogsUrl({ env: 'dev', types: ['', 'action', ''] as any });
        expect(url).toContain('types=action');
        expect(url).not.toMatch(/types=,|types=.*,$/);
    });

    it('includes valid scalar filters', () => {
        const url = getLogsUrl({ env: 'dev', connections: 'conn-1', integrations: 'github' });
        expect(url).toContain('connections=conn-1');
        expect(url).toContain('integrations=github');
    });

    it('includes valid array filters joined by comma', () => {
        const url = getLogsUrl({ env: 'dev', types: ['action', 'sync'] as any });
        expect(url).toContain('types=action%2Csync');
    });

    it('includes operationId when set', () => {
        const url = getLogsUrl({ env: 'dev', operationId: 'op-123' });
        expect(url).toContain('operationId=op-123');
    });

    it('omits operationId when null', () => {
        const url = getLogsUrl({ env: 'dev', operationId: null });
        expect(url).not.toContain('operationId=');
    });

    it('uses the correct env in the path', () => {
        const url = getLogsUrl({ env: 'staging' });
        expect(url).toMatch(/^\/staging\/logs\?/);
    });
});
