import { describe, expect, it } from 'vitest';

import { logsListState } from './listState';

const base = { rowCount: 0, isLoading: false, isError: false, hasAnyOperation: undefined };

describe('logsListState', () => {
    it('shows rows whenever there are any, even after a failed refetch', () => {
        expect(logsListState({ ...base, rowCount: 3, isError: true })).toBe('rows');
    });

    it('is loading while the list loads', () => {
        expect(logsListState({ ...base, isLoading: true })).toBe('loading');
    });

    it('is an error when the list fails to load', () => {
        expect(logsListState({ ...base, isError: true })).toBe('error');
    });

    it('stays loading until it knows whether the environment has any operation', () => {
        expect(logsListState(base)).toBe('loading');
    });

    it('is no results when the environment has operations outside the filters', () => {
        expect(logsListState({ ...base, hasAnyOperation: true })).toBe('noResults');
    });

    it('is empty when the environment has no operation at all', () => {
        expect(logsListState({ ...base, hasAnyOperation: false })).toBe('empty');
    });
});
