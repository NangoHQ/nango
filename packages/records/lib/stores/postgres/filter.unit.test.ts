import knex from 'knex';
import { describe, expect, it } from 'vitest';

import { applyRecordFilter } from './postgres.js';

const db = knex({ client: 'pg' });

function sqlFor(filter: string): string {
    const query = applyRecordFilter(db.from('records').select('*'), db, filter);
    return query.toSQL().sql;
}

describe('applyRecordFilter', () => {
    it('filters ADDED only', () => {
        expect(sqlFor('ADDED')).toBe('select * from "records" where "deleted_at" is null and "created_at" = updated_at');
    });

    it('filters UPDATED only', () => {
        expect(sqlFor('UPDATED')).toBe('select * from "records" where "deleted_at" is null and "created_at" != updated_at');
    });

    it('filters DELETED only', () => {
        expect(sqlFor('DELETED')).toBe('select * from "records" where "deleted_at" is not null');
    });

    it('filters ADDED,UPDATED without redundant created_at comparison', () => {
        expect(sqlFor('ADDED,UPDATED')).toBe('select * from "records" where "deleted_at" is null');
    });

    it('filters UPDATED,DELETED including deleted records', () => {
        expect(sqlFor('UPDATED,DELETED')).toBe(
            'select * from "records" where (("deleted_at" is null and "created_at" != updated_at) or "deleted_at" is not null)'
        );
    });

    it('filters ADDED,DELETED including deleted records', () => {
        expect(sqlFor('ADDED,DELETED')).toBe(
            'select * from "records" where (("deleted_at" is null and "created_at" = updated_at) or "deleted_at" is not null)'
        );
    });

    it('does not exclude deleted records for ADDED,UPDATED,DELETED', () => {
        expect(sqlFor('ADDED,UPDATED,DELETED')).toBe('select * from "records"');
    });

    it('handles lowercase and whitespace-padded tokens', () => {
        expect(sqlFor(' updated , deleted ')).toBe(
            'select * from "records" where (("deleted_at" is null and "created_at" != updated_at) or "deleted_at" is not null)'
        );
        expect(sqlFor(' added ')).toBe('select * from "records" where "deleted_at" is null and "created_at" = updated_at');
    });

    it('returns unfiltered query when no recognized tokens are present', () => {
        expect(sqlFor('UNKNOWN')).toBe('select * from "records"');
    });
});
