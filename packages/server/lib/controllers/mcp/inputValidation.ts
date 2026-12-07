import type { ResolvedLegacyAction } from '@nangohq/shared';
import type { JSONSchema7Definition } from 'json-schema';

const DEFINITIONS_PREFIX = '#/definitions/';
const MAX_DEPTH = 5;

/**
 * True only when the action's input schema clearly takes no string.
 * A schema shape this does not recognise counts as taking one, so the input reaches the action as it does over REST.
 */
export function rejectsStringInput(action: Exclude<ResolvedLegacyAction, { kind: 'missing' }>): boolean {
    const model = action.kind === 'catalog' ? action.tool.input : action.config.input;
    const schema = action.kind === 'catalog' ? action.tool.jsonSchema : action.config.models_json_schema;
    if (!model || !schema?.definitions) {
        return false;
    }
    return excludesString(schema.definitions[model], schema.definitions, 0);
}

function excludesString(schema: JSONSchema7Definition | undefined, definitions: Record<string, JSONSchema7Definition>, depth: number): boolean {
    if (typeof schema !== 'object' || depth > MAX_DEPTH) {
        return false;
    }
    if (schema.type !== undefined) {
        return ![schema.type].flat().includes('string');
    }
    const branches = schema.anyOf ?? schema.oneOf;
    if (branches) {
        return branches.length > 0 && branches.every((branch) => excludesString(branch, definitions, depth + 1));
    }
    if (schema.$ref?.startsWith(DEFINITIONS_PREFIX)) {
        return excludesString(definitions[schema.$ref.slice(DEFINITIONS_PREFIX.length)], definitions, depth + 1);
    }
    return false;
}
