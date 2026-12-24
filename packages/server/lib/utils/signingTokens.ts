import * as crypto from 'node:crypto';

import { dek, envs } from '../env.js';

type SigningTokenName = 'NANGO_SESSION_SIGNING_TOKEN' | 'NANGO_PASSWORD_RESET_SIGNING_TOKEN';

const HKDF_SALT = 'signing_token_v1';
/** One label per purpose, so the derived tokens differ. Changing a label invalidates everything signed with that token. */
const HKDF_INFO: Record<SigningTokenName, string> = {
    NANGO_SESSION_SIGNING_TOKEN: 'nango-session-signing',
    NANGO_PASSWORD_RESET_SIGNING_TOKEN: 'nango-password-reset-signing'
};

/** Signs the dashboard session cookie. Throws when no token is available. */
export function getSessionSigningToken(): string {
    return resolveSigningToken('NANGO_SESSION_SIGNING_TOKEN');
}

/** Signs password reset links. Throws when no token is available. */
export function getPasswordResetSigningToken(): string {
    return resolveSigningToken('NANGO_PASSWORD_RESET_SIGNING_TOKEN');
}

/**
 * The configured token, else a sub-key of the data encryption key, which is stable across restarts
 * and replicas. Throws when neither is available. The deprecated NANGO_ADMIN_KEY is already applied
 * as a default for both tokens when the env vars are parsed (see ENVS in @nangohq/utils).
 */
function resolveSigningToken(name: SigningTokenName): string {
    const token = envs[name];
    if (token) {
        return token;
    }

    const encryptionKey = dek.get();
    if (!encryptionKey) {
        throw new Error(
            `${name} is required when no encryption key is configured. Set it to a strong random value, for example the output of: openssl rand -base64 32`
        );
    }
    return Buffer.from(crypto.hkdfSync('sha256', encryptionKey, HKDF_SALT, HKDF_INFO[name], 32)).toString('base64url');
}
