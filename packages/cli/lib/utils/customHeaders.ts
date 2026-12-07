import { Err, Ok } from './result.js';

import type { Result } from '@nangohq/types';

// RFC 9110 field-name token.
const HEADER_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

// The CLI sets these itself, or the transport owns them. Letting a flag override them would break
// auth or the request body rather than help get through a proxy.
const RESERVED_HEADERS = new Set([
    'authorization',
    'user-agent',
    'content-type',
    'content-length',
    'content-encoding',
    'accept-encoding',
    'transfer-encoding',
    'host',
    'connection',
    'keep-alive',
    'upgrade',
    'te',
    'trailer',
    'expect',
    'cookie'
]);

let customHeaders: Record<string, string> = {};

/**
 * Parse repeated `--header "Name: value"` flags.
 */
export function parseCustomHeaders(raw: string[] | undefined): Result<Record<string, string>> {
    const headers: Record<string, string> = {};
    for (const entry of raw ?? []) {
        const separator = entry.indexOf(':');
        if (separator === -1) {
            // Never echo the entry: without a separator it may be a bare secret.
            return Err(new Error('Invalid --header. Expected "Name: value".'));
        }

        const name = entry.slice(0, separator).trim();
        const value = entry.slice(separator + 1).trim();

        if (!HEADER_NAME.test(name)) {
            return Err(new Error(`Invalid --header name "${name}".`));
        }
        if (hasControlCharacter(value)) {
            return Err(new Error(`Invalid --header value for "${name}": it must not contain control characters or line breaks.`));
        }
        if (!value) {
            return Err(new Error(`Invalid --header value for "${name}": it must not be empty.`));
        }

        const lower = name.toLowerCase();
        if (RESERVED_HEADERS.has(lower)) {
            return Err(new Error(`--header cannot set "${name}", the CLI manages it.`));
        }
        if (Object.keys(headers).some((existing) => existing.toLowerCase() === lower)) {
            return Err(new Error(`--header "${name}" was passed more than once.`));
        }

        headers[name] = value;
    }
    return Ok(headers);
}

/**
 * Headers added to every request the CLI makes to the Nango API (NANGO_HOSTPORT), for example
 * Cloudflare Access service tokens. Only send them to the Nango host: they usually carry secrets.
 */
export function setCustomHeaders(headers: Record<string, string>): void {
    customHeaders = { ...headers };
}

export function getCustomHeaders(): Record<string, string> {
    return customHeaders;
}

// RFC 9110 field values allow tab but no other control character. Undici and Node reject them only
// when the request is sent, so catch them while parsing the flag.
function hasControlCharacter(value: string): boolean {
    for (let i = 0; i < value.length; i++) {
        const code = value.charCodeAt(i);
        if ((code < 0x20 && code !== 0x09) || code === 0x7f) {
            return true;
        }
    }
    return false;
}
