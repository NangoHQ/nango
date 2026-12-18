import * as z from 'zod/v4';

// Scalar inputs are valid for some tools, so keep all JSON types in the advertised schema.
export const toolInputSchema = z
    .json()
    .meta({
        type: ['object', 'array', 'string', 'number', 'boolean', 'null'],
        description: 'Match the input schema. Pass objects and arrays directly as JSON without encoding them as strings.'
    })
    .optional();
