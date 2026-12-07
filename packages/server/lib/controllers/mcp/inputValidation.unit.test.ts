import { describe, expect, it } from 'vitest';

import { catalogStore, getCatalogTool, listCatalogTools } from '@nangohq/shared';

import { rejectsStringInput } from './inputValidation.js';

import type { ResolvedLegacyAction } from '@nangohq/shared';
import type { JSONSchema7 } from 'json-schema';

function deployed(schema: JSONSchema7 | null, model: string | null = 'Input'): Exclude<ResolvedLegacyAction, { kind: 'missing' }> {
    return { kind: 'deployed', config: { id: 1, version: '1', input: model, models_json_schema: schema } } as Exclude<
        ResolvedLegacyAction,
        { kind: 'missing' }
    >;
}

function withInput(input: JSONSchema7, definitions: Record<string, JSONSchema7> = {}) {
    return deployed({ definitions: { Input: input, ...definitions } });
}

describe('rejectsStringInput', () => {
    it.each([
        { type: 'object', properties: { calendarId: { type: 'string' } }, required: ['calendarId'] },
        { type: 'array', items: { type: 'string' } },
        { type: 'null' },
        { type: 'number' },
        { type: ['object', 'null'] },
        { anyOf: [{ type: 'object' }, { type: 'null' }] },
        { oneOf: [{ type: 'object' }, { type: 'array' }] },
        { anyOf: [{ oneOf: [{ type: 'object' }, { type: 'object' }] }, { type: 'null' }] }
    ] as JSONSchema7[])('rejects a string for %j', (schema) => {
        expect(rejectsStringInput(withInput(schema))).toBe(true);
    });

    it.each([
        { type: 'string', pattern: '^[0-9]+$' },
        { type: 'string', enum: ['a', 'b'] },
        { type: ['string', 'null'] },
        { anyOf: [{ type: 'string', minLength: 50 }, { type: 'null' }] },
        { oneOf: [{ type: 'string' }, { type: 'string', minLength: 1 }] }
    ] as JSONSchema7[])('takes a string for %j', (schema) => {
        expect(rejectsStringInput(withInput(schema))).toBe(false);
    });

    it.each([
        {},
        { properties: { calendarId: { type: 'string' } } },
        { enum: [1, 2] },
        { allOf: [{ type: 'object' }] },
        { anyOf: [] },
        { anyOf: [{ type: 'object' }, {}] },
        { $ref: '#/definitions/Missing' },
        { $ref: 'https://example.com/schema.json' }
    ] as JSONSchema7[])('takes a string when the schema does not say: %j', (schema) => {
        expect(rejectsStringInput(withInput(schema))).toBe(false);
    });

    it('follows a reference to another definition', () => {
        expect(rejectsStringInput(withInput({ $ref: '#/definitions/Event' }, { Event: { type: 'object' } }))).toBe(true);
        expect(rejectsStringInput(withInput({ $ref: '#/definitions/Name' }, { Name: { type: 'string' } }))).toBe(false);
    });

    it('takes a string when references never resolve to a type', () => {
        expect(rejectsStringInput(withInput({ $ref: '#/definitions/Input' }))).toBe(false);
    });

    it('takes a string for deployments without a JSON schema', () => {
        expect(rejectsStringInput(deployed(null))).toBe(false);
        expect(rejectsStringInput(deployed({ definitions: { Input: { type: 'object' } } }, null))).toBe(false);
        expect(rejectsStringInput(deployed({}))).toBe(false);
        expect(rejectsStringInput(deployed({ definitions: {} }))).toBe(false);
    });

    it('rejects a string for the Calendar create-event catalog action', () => {
        const tool = getCatalogTool('google-calendar', 'create-event');
        if (!tool) throw new Error('Missing Calendar catalog action');
        expect(rejectsStringInput({ kind: 'catalog', tool })).toBe(true);
    });

    it('recognises the input schema of every catalog action that takes input', () => {
        const unrecognised: string[] = [];
        for (const provider of catalogStore.listProviders()) {
            for (const tool of listCatalogTools(provider)) {
                if (tool.input && !rejectsStringInput({ kind: 'catalog', tool })) unrecognised.push(`${provider}/${tool.name}`);
            }
        }
        expect(unrecognised).toEqual([]);
    });
});
