import type { ResolvedLegacyAction } from '@nangohq/shared';
import type { JSONSchema7Definition } from 'json-schema';

const DEFINITIONS_PREFIX = '#/definitions/';
const MAX_DEPTH = 5;
const MAX_FIELDS_TO_CHECK = 32;
const STRUCTURED_TYPES: unknown[] = ['object', 'array'];

type Action = Exclude<ResolvedLegacyAction, { kind: 'missing' }>;

function inputDefinition(action: Action) {
    const model = action.kind === 'catalog' ? action.tool.input : action.config.input;
    const schema = action.kind === 'catalog' ? action.tool.jsonSchema : action.config.models_json_schema;
    return model && schema?.definitions ? { root: schema.definitions[model], definitions: schema.definitions } : undefined;
}

// Best-effort warning for simple closed objects only. Never validate nested values or log field names.
export function hasUndeclaredInputField(action: Action, input: unknown): boolean {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
    const root = inputDefinition(action)?.root;
    if (
        !root ||
        typeof root !== 'object' ||
        root.type !== 'object' ||
        root.additionalProperties !== false ||
        root.patternProperties ||
        root.$ref ||
        root.anyOf ||
        root.oneOf ||
        root.allOf
    ) {
        return false;
    }

    let checked = 0;
    for (const key in input) {
        if (++checked > MAX_FIELDS_TO_CHECK) break;
        if (Object.hasOwn(input, key) && !Object.hasOwn(root.properties ?? {}, key)) return true;
    }
    return false;
}

/**
 * True only when the action's input schema clearly takes an object or an array, and nothing a string could stand for.
 * A schema shape this does not recognise counts as taking a string, so the input reaches the action unchanged.
 */
export function expectsStructuredInput(action: Action): boolean {
    const definition = inputDefinition(action);
    if (!definition) return false;
    const types = rootTypes(definition.root, definition.definitions, 0);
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
