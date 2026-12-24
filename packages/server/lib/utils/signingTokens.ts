import * as crypto from 'node:crypto';

import { flagHasAuth, flagHasManagedAuth } from '@nangohq/utils';

import { dek, envs } from '../env.js';

type SigningTokenName = 'NANGO_SESSION_SIGNING_TOKEN' | 'NANGO_PASSWORD_RESET_SIGNING_TOKEN';

const HKDF_SALT = 'signing_token_v1';
/** One label per purpose, so the derived tokens differ. Changing a label invalidates everything signed with that token. */
const HKDF_INFO: Record<SigningTokenName, string> = {
    NANGO_SESSION_SIGNING_TOKEN: 'nango-session-signing',
    NANGO_PASSWORD_RESET_SIGNING_TOKEN: 'nango-password-reset-signing'
};

/** Shared by every session middleware in this process, which all read the same cookie. */
const processSessionToken = crypto.randomBytes(32).toString('base64url');

/**
 * Signs the dashboard session cookie. Throws when no token is available, unless login is disabled:
 * a session then only caches the user each request resolves again anyway, so it does not need to
 * outlive this process or be shared with other replicas.
 */
export function getSessionSigningToken(): string {
    const token = resolveSigningToken('NANGO_SESSION_SIGNING_TOKEN');
    if (token) {
        return token;
    }
    if (!flagHasAuth && !flagHasManagedAuth) {
        return processSessionToken;
    }
    throw missingSigningToken('NANGO_SESSION_SIGNING_TOKEN');
}

/** Signs password reset links. Throws when no token is available. */
export function getPasswordResetSigningToken(): string {
    const token = resolveSigningToken('NANGO_PASSWORD_RESET_SIGNING_TOKEN');
    if (!token) {
        throw missingSigningToken('NANGO_PASSWORD_RESET_SIGNING_TOKEN');
    }
    return token;
}

/**
 * The configured token, else a sub-key of the data encryption key, which is stable across restarts
 * and replicas. Undefined when neither is available. The deprecated NANGO_ADMIN_KEY is already applied
 * as a default for both tokens when the env vars are parsed (see ENVS in @nangohq/utils).
 */
function resolveSigningToken(name: SigningTokenName): string | undefined {
    const token = envs[name];
    if (token) {
        return token;
    }

    const encryptionKey = dek.get();
    if (!encryptionKey) {
        return undefined;
    }
    return Buffer.from(crypto.hkdfSync('sha256', encryptionKey, HKDF_SALT, HKDF_INFO[name], 32)).toString('base64url');
}

function missingSigningToken(name: SigningTokenName): Error {
    return new Error(
        `${name} is required when no encryption key is configured. Set it to a strong random value, for example the output of: openssl rand -base64 32`
    );
}
