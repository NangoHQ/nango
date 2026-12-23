import { describe, expect, it } from 'vitest';

import { CatalogReader, CatalogStore, getCatalogTool, PUBLISHED_CATALOG_DIR } from '@nangohq/shared';

import { expectsStructuredInput, hasUndeclaredInputField } from './actionInputSchema.js';

import type { ResolvedLegacyAction } from '@nangohq/shared';
import type { JSONSchema7 } from 'json-schema';

function deployed(schema: JSONSchema7 | null, model: string | null = 'Input'): Exclude<ResolvedLegacyAction, { kind: 'missing' }> {
    return { kind: 'deployed', config: { id: 1, version: '1', input: model, models_json_schema: schema } } as Exclude<
        ResolvedLegacyAction,
        { kind: 'missing' }
    >;
}

function withInput(input: unknown, definitions: Record<string, JSONSchema7> = {}) {
    return deployed({ definitions: { Input: input, ...definitions } } as JSONSchema7);
}

describe('hasUndeclaredInputField', () => {
    const closed = { type: 'object', additionalProperties: false, properties: { meta: { type: 'object', additionalProperties: false } } };

    it('checks only top-level fields and ignores inherited property names on the schema', () => {
        expect(hasUndeclaredInputField(withInput(closed), { meta: { nested: true } })).toBe(false);
        expect(hasUndeclaredInputField(withInput(closed), { constructor: true })).toBe(true);
    });

    it('skips pattern-based schemas and stops after 32 fields', () => {
        expect(hasUndeclaredInputField(withInput({ ...closed, patternProperties: { '^x': {} } }), { x: 1 })).toBe(false);
        const properties = Object.fromEntries(Array.from({ length: 32 }, (_, index) => [index, {}]));
        expect(hasUndeclaredInputField(withInput({ ...closed, properties }), { ...properties, extra: true })).toBe(false);
    });
});

describe('expectsStructuredInput', () => {
    it.each([
        { type: 'object', properties: { calendarId: { type: 'string' } }, required: ['calendarId'] },
        { type: 'array', items: { type: 'string' } },
        { type: ['object', 'null'] },
        { anyOf: [{ type: 'object' }, { type: 'null' }] },
        { oneOf: [{ type: 'object' }, { type: 'array' }] },
        { anyOf: [{ oneOf: [{ type: 'object' }, { type: 'object' }] }, { type: 'null' }] }
    ])('is true for %j', (schema) => {
        expect(expectsStructuredInput(withInput(schema))).toBe(true);
    });

    it.each([
        { type: 'string', pattern: '^[0-9]+$' },
        { type: ['string', 'null'] },
        { anyOf: [{ type: 'string', minLength: 50 }, { type: 'null' }] },
        { oneOf: [{ type: 'object' }, { type: 'string' }] }
    ])('is false when the schema takes a string: %j', (schema) => {
        expect(expectsStructuredInput(withInput(schema))).toBe(false);
    });

    // A coerced scalar such as z.coerce.number() is generated as its output type, and the action accepts "5".
    it.each([{ type: 'number' }, { type: 'integer' }, { type: 'boolean' }, { type: 'null' }, { anyOf: [{ type: 'object' }, { type: 'number' }] }])(
        'is false when a string could stand for the input: %j',
        (schema) => {
            expect(expectsStructuredInput(withInput(schema))).toBe(false);
        }
    );

    it.each([
        {},
        { properties: { calendarId: { type: 'string' } } },
        { enum: [1, 2] },
        { allOf: [{ type: 'object' }] },
        { anyOf: [] },
        { anyOf: [{ type: 'object' }, {}] },
        { $ref: '#/definitions/Missing' },
        { $ref: 'https://example.com/schema.json' }
    ])('is false when the schema does not say: %j', (schema) => {
        expect(expectsStructuredInput(withInput(schema))).toBe(false);
    });

    it.each([{ anyOf: 'object' }, { anyOf: { type: 'object' } }, { oneOf: 5 }, { anyOf: [null] }, { $ref: 5 }, { type: {} }, null, 'object'])(
        'is false for a malformed schema: %j',
        (schema) => {
            expect(expectsStructuredInput(withInput(schema))).toBe(false);
        }
    );

    it('follows a reference to another definition', () => {
        expect(expectsStructuredInput(withInput({ $ref: '#/definitions/Event' }, { Event: { type: 'object' } }))).toBe(true);
        expect(expectsStructuredInput(withInput({ $ref: '#/definitions/Name' }, { Name: { type: 'string' } }))).toBe(false);
    });

    it('is false when references never resolve to a type', () => {
        expect(expectsStructuredInput(withInput({ $ref: '#/definitions/Input' }))).toBe(false);
    });

    it('resolves a shared definition only once per call', () => {
        let reads = 0;
        const action = deployed({
            definitions: {
                Input: { anyOf: Array.from({ length: 16 }, () => ({ $ref: '#/definitions/Event' })) },
                get Event(): JSONSchema7 {
                    reads++;
                    return { oneOf: [{ type: 'object' }, { type: 'array' }] };
                }
            }
        });
        expect(expectsStructuredInput(action)).toBe(true);
        expect(reads).toBe(1);
        expect(expectsStructuredInput(action)).toBe(true);
        expect(reads).toBe(2);
    });

    it('passes through cycles even when another branch is structured', () => {
        expect(expectsStructuredInput(withInput({ oneOf: [{ type: 'object' }, { $ref: '#/definitions/Input' }] }))).toBe(false);
    });

    it('bounds total work across branches and skips oversized type lists', () => {
        const group = { oneOf: Array.from({ length: 10 }, () => ({ type: 'object' })) };
        expect(expectsStructuredInput(withInput({ anyOf: Array.from({ length: 10 }, () => group) }))).toBe(false);
        expect(expectsStructuredInput(withInput({ type: Array.from({ length: 200 }, () => 'object') }))).toBe(false);
    });

    it('is false for deployments without a JSON schema', () => {
        expect(expectsStructuredInput(deployed(null))).toBe(false);
        expect(expectsStructuredInput(deployed({ definitions: { Input: { type: 'object' } } }, null))).toBe(false);
        expect(expectsStructuredInput(deployed({}))).toBe(false);
        expect(expectsStructuredInput(deployed({ definitions: {} }))).toBe(false);
    });

    it('is true for a catalog action that takes input', () => {
        const tool = getCatalogTool('github', 'create-issue');
        if (!tool) throw new Error('Missing GitHub catalog action');
        expect(expectsStructuredInput({ kind: 'catalog', tool })).toBe(true);
    });

    it('is false for a catalog action without input', () => {
        const tool = getCatalogTool('replicate', 'list-models');
        if (!tool) throw new Error('Missing Replicate catalog action');
        expect(expectsStructuredInput({ kind: 'catalog', tool })).toBe(false);
    });

    it('recognises the input schema of every published catalog action that takes input', () => {
        const published = new CatalogStore({ dir: PUBLISHED_CATALOG_DIR, maxProviders: 50, maxBytes: 50 * 1024 * 1024 });
        const reader = new CatalogReader(published);
        const unrecognised: string[] = [];
        for (const provider of published.listProviders()) {
            for (const tool of reader.listActions(provider)) {
                const root = tool.input ? tool.jsonSchema?.definitions?.[tool.input] : undefined;
                const takesInput = typeof root === 'object' && root.type !== 'null';
                if (takesInput && !expectsStructuredInput({ kind: 'catalog', tool })) unrecognised.push(`${provider}/${tool.name}`);
            }
        }
        expect(unrecognised).toEqual([]);
    }, 30_000);
});
