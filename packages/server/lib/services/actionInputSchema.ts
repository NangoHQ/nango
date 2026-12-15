import type { ResolvedLegacyAction } from '@nangohq/shared';
import type { JSONSchema7Definition } from 'json-schema';

const DEFINITIONS_PREFIX = '#/definitions/';
const MAX_DEPTH = 5;
const MAX_FIELDS_TO_CHECK = 32;
const MAX_SCHEMA_STEPS = 128;
const MAX_REF_LENGTH = 1024;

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
    // Count every branch, reference and type entry, including repeated references.
    // A depth limit alone cannot bound the work for wide unions.
    let remaining = MAX_SCHEMA_STEPS;
    let structured = false;
    const resolved = new Set<string>();
    const { root, definitions } = definition;

    function visit(schema: JSONSchema7Definition | undefined, depth: number): boolean {
        if (--remaining < 0 || depth > MAX_DEPTH || !schema || typeof schema !== 'object') return false;

        if (schema.type !== undefined) {
            const types = Array.isArray(schema.type) ? schema.type : [schema.type];
            if (!types.length || types.length > remaining) return false;
            remaining -= types.length;
            for (const type of types) {
                if (type === 'object' || type === 'array') structured = true;
                else if (type !== 'null') return false;
            }
            return true;
        }

        const branches = schema.anyOf ?? schema.oneOf;
        if (Array.isArray(branches)) {
            if (!branches.length || branches.length > remaining) return false;
            return branches.every((branch) => visit(branch, depth + 1));
        }

        const ref = schema.$ref;
        if (typeof ref !== 'string' || ref.length > MAX_REF_LENGTH || !ref.startsWith(DEFINITIONS_PREFIX)) return false;
        if (resolved.has(ref)) return true;
        // Only cache completed visits so a cycle falls back to pass-through.
        if (!visit(definitions[ref.slice(DEFINITIONS_PREFIX.length)], depth + 1)) return false;
        resolved.add(ref);
        return true;
    }

    return visit(root, 0) && structured;
}
