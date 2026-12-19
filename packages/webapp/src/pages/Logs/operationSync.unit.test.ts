import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { countNewer, operationsListKey, syncOperationIntoLists, syncOperationsIntoList, unfinished } from './operationSync.js';

import type { OperationRow } from '@nangohq/types';

function op(id: string, state: OperationRow['state'], endedAt: string | null = null, createdAt = '2026-11-27T12:00:00.000Z'): OperationRow {
    return { id, state, createdAt, startedAt: '2026-11-27T12:00:00Z', endedAt } as OperationRow;
}

describe('countNewer', () => {
    const loaded = [op('b', 'running', null, '2026-11-27T12:00:10.000Z'), op('a', 'success', null, '2026-11-27T12:00:00.000Z')];

    it('counts head rows created after the newest loaded row', () => {
        const head = [op('d', 'running', null, '2026-11-27T12:00:30.000Z'), op('c', 'running', null, '2026-11-27T12:00:20.000Z'), ...loaded];
        expect(countNewer(head, loaded)).toBe(2);
    });

    it('still counts when the newest loaded row has left the head', () => {
        const head = [op('c', 'running', null, '2026-11-27T12:00:20.000Z'), op('x', 'running', null, '2026-11-27T11:00:00.000Z')];
        expect(countNewer(head, loaded)).toBe(1);
    });

    it('counts nothing when the list is empty', () => {
        expect(countNewer([op('c', 'running')], [])).toBe(0);
    });
});

describe('unfinished', () => {
    it('keeps waiting and running rows', () => {
        expect(unfinished([op('a', 'waiting'), op('b', 'running'), op('c', 'failed'), op('d', 'success')]).map((o) => o.id)).toEqual(['a', 'b']);
    });
});

describe('syncOperationsIntoList', () => {
    it('updates rows across pages in place, even when they no longer match the status filter', () => {
        const client = new QueryClient();
        const key = [...operationsListKey('dev'), ['running'], 'filters'];
        client.setQueryData(key, {
            pages: [
                { data: [op('a', 'running')], pagination: { total: 2, cursor: 'x' } },
                { data: [op('b', 'running')], pagination: { total: 2, cursor: null } }
            ],
            pageParams: [null, 'x']
        });

        syncOperationsIntoList(client, key, [op('a', 'failed', '2026-11-27T12:00:05Z'), op('b', 'success', '2026-11-27T12:00:06Z')]);

        const data = client.getQueryData<{ pages: { data: OperationRow[] }[] }>(key);
        expect(data?.pages.map((page) => page.data[0]?.state)).toEqual(['failed', 'success']);
        expect(client.getQueryState(key)?.isInvalidated).toBe(false);
    });
});

describe('syncOperationIntoLists', () => {
    it('updates the matching row in every cached list and leaves the others alone', () => {
        const client = new QueryClient();
        const page = { data: [op('a', 'running'), op('b', 'running')], pagination: { total: 2, cursor: null } };
        client.setQueryData([...operationsListKey('dev'), [], 'filters-1'], { pages: [page], pageParams: [null] });
        client.setQueryData([...operationsListKey('dev'), ['success', 'running'], 'filters-2'], { pages: [page], pageParams: [null] });

        syncOperationIntoLists(client, 'dev', op('a', 'success', '2026-11-27T12:00:05Z'));

        for (const key of [
            [[], 'filters-1'],
            [['success', 'running'], 'filters-2']
        ]) {
            const data = client.getQueryData<{ pages: { data: OperationRow[] }[] }>([...operationsListKey('dev'), ...key]);
            expect(data?.pages[0]?.data.map((row) => row.state)).toEqual(['success', 'running']);
            expect(data?.pages[0]?.data[0]?.endedAt).toBe('2026-11-27T12:00:05Z');
        }
    });

    it('refetches a list whose status filter no longer matches, instead of relabelling the row', () => {
        const client = new QueryClient();
        const key = [...operationsListKey('dev'), ['running'], 'filters'];
        client.setQueryData(key, { pages: [{ data: [op('a', 'running')], pagination: { total: 1, cursor: null } }], pageParams: [null] });

        syncOperationIntoLists(client, 'dev', op('a', 'success', '2026-11-27T12:00:05Z'));

        const data = client.getQueryData<{ pages: { data: OperationRow[] }[] }>(key);
        expect(data?.pages[0]?.data[0]?.state).toBe('running');
        expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    });
});
