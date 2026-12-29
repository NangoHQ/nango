import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import * as z from 'zod';

import type { SimplifiedJSONSchema } from '@nangohq/types';
import type { ClassValue } from 'clsx';
import type { ZodTypeAny } from 'zod';

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

export function jsonSchemaToZod(schema: SimplifiedJSONSchema): ZodTypeAny {
    if (schema.hidden) {
        return z.string().optional();
    }

    if (schema.enum && schema.enum.length > 0) {
        const enumSchema = z.enum(schema.enum as [string, ...string[]]);
        if ('optional' in schema && schema.optional === true) {
            return z.union([enumSchema, z.literal('')]);
        }
        return enumSchema;
    }

    let fieldString = z.string();
    if (schema.format === 'hostname') {
        fieldString = fieldString.regex(/^[a-zA-Z0-9.-]+$/, 'Invalid hostname');
    } else if (schema.format === 'uuid') {
        fieldString = fieldString.uuid();
    } else if (schema.format === 'uri') {
        fieldString = fieldString.url();
    } else if (schema.format === 'email') {
        fieldString = fieldString.email();
    } else {
        // Some providers takes empty default_value
        // so we need to differentiate empty and not defined
        // note that "optional" could work but does not exactly mean the same
        if (typeof schema.default_value === 'undefined') {
            fieldString = fieldString.min(1, 'This field is required');
        }
    }
    if (schema.pattern) {
        fieldString = fieldString.regex(new RegExp(schema.pattern), { message: `Incorrect ${schema.title}` });
    }

    if ('optional' in schema && schema.optional === true) {
        // https://stackoverflow.com/questions/73715295/react-hook-form-with-zod-resolver-optional-field
        return z.union([fieldString, z.literal('')]);
    }

    return fieldString;
}

export function getAllowedCallbackOrigin(apiURL: string): string | null {
    try {
        return new URL(apiURL).origin;
    } catch {
        return null;
    }
}

// Other scripts on the host page can post strings or other primitives to this window.
export function hasMessageType(data: unknown): data is { type: unknown } {
    return typeof data === 'object' && data !== null && 'type' in data;
}

// crypto.randomUUID is missing before Safari 15.4 and Chrome 92, and outside secure contexts.
export function randomUUID(): string {
    if (typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }

    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    const variant = ((parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20)}`;
}

export function compactErrorDisplay(message: string): string {
    try {
        const parsed = JSON.parse(message);
        return JSON.stringify(parsed);
    } catch {
        return message;
    }
}
