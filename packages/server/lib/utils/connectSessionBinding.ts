import * as crypto from 'node:crypto';

import { stringTimingSafeEqual } from '@nangohq/utils';

/**
 * Cookie the customer's backend sets on the Nango host in the end user's browser, holding the
 * `browser_binding_token` returned by `POST /connect/sessions`. Checked on connect-session
 * authenticated browser navigations when the `connect-session-browser-binding` flag is on.
 */
export const CONNECT_SESSION_BINDING_COOKIE = 'nango_connect_session_binding';

const HKDF_INFO = 'nango-connect-session-browser-binding';
const HKDF_SALT = 'connect_session_binding_v1';

/**
 * Derive the binding key: a dedicated secret when configured, else a sub-key of the data
 * encryption key so no new secret is needed on existing deployments. Returns null when
 * neither is available (encryption disabled and no dedicated secret).
 */
export function resolveBindingKey({ secret, dek }: { secret: string | undefined; dek: string }): Buffer | null {
    const ikm = secret || dek;
    if (!ikm) {
        return null;
    }
    return Buffer.from(crypto.hkdfSync('sha256', ikm, HKDF_SALT, HKDF_INFO, 32));
}

/**
 * Stateless token for a connect session: base64url(HMAC-SHA256(key, "connect_session:<id>")).
 * No migration is needed, the session id is the only state involved.
 */
export function computeBindingToken({ key, sessionId }: { key: Buffer; sessionId: number }): string {
    return crypto.createHmac('sha256', key).update(`connect_session:${sessionId}`).digest('base64url');
}

export function verifyBindingToken({ key, sessionId, received }: { key: Buffer; sessionId: number; received: string | undefined }): boolean {
    if (typeof received !== 'string' || received.length === 0) {
        return false;
    }
    return stringTimingSafeEqual(received, computeBindingToken({ key, sessionId }));
}

/**
 * Every binding cookie value in a raw `Cookie` header. A browser can send several with the same
 * name, for example a host-only one set by the dashboard and a parent-domain one set by the
 * customer, and `cookie-parser` keeps only the first.
 */
export function readBindingCookies(cookieHeader: string | undefined): string[] {
    if (!cookieHeader) {
        return [];
    }
    const values: string[] = [];
    for (const pair of cookieHeader.split(';')) {
        const separator = pair.indexOf('=');
        if (separator === -1 || pair.slice(0, separator).trim() !== CONNECT_SESSION_BINDING_COOKIE) {
            continue;
        }
        const value = pair.slice(separator + 1).trim();
        if (value) {
            values.push(value);
        }
    }
    return values;
}
