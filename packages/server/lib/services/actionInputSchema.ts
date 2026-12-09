import type { ResolvedLegacyAction } from '@nangohq/shared';
import type { JSONSchema7Definition } from 'json-schema';

const DEFINITIONS_PREFIX = '#/definitions/';
const MAX_DEPTH = 5;
const STRUCTURED_TYPES: unknown[] = ['object', 'array'];

/**
 * True only when the action's input schema clearly takes an object or an array, and nothing a string could stand for.
 * A schema shape this does not recognise counts as taking a string, so the input reaches the action unchanged.
 */
export function expectsStructuredInput(action: Exclude<ResolvedLegacyAction, { kind: 'missing' }>): boolean {
    const model = action.kind === 'catalog' ? action.tool.input : action.config.input;
    const schema = action.kind === 'catalog' ? action.tool.jsonSchema : action.config.models_json_schema;
    if (!model || !schema?.definitions) {
        return false;
    }
    const types = rootTypes(schema.definitions[model], schema.definitions, 0);
    return types !== null && types.some((type) => STRUCTURED_TYPES.includes(type)) && types.every((type) => type === 'null' || STRUCTURED_TYPES.includes(type));
}

function rootTypes(schema: JSONSchema7Definition | undefined, definitions: Record<string, JSONSchema7Definition>, depth: number): unknown[] | null {
    if (typeof schema !== 'object' || schema === null || depth > MAX_DEPTH) {
        return null;
    }
    if (schema.type !== undefined) {
        return [schema.type].flat();
    }
    const branches: unknown = schema.anyOf ?? schema.oneOf;
    if (Array.isArray(branches)) {
        const types: unknown[] = [];
        for (const branch of branches) {
            const branchTypes = rootTypes(branch as JSONSchema7Definition, definitions, depth + 1);
            if (!branchTypes) return null;
            types.push(...branchTypes);
        }
        return types;
    }
    const ref: unknown = schema.$ref;
    if (typeof ref === 'string' && ref.startsWith(DEFINITIONS_PREFIX)) {
        return rootTypes(definitions[ref.slice(DEFINITIONS_PREFIX.length)], definitions, depth + 1);
    }
    return null;
}
