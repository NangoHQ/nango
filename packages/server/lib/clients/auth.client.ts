import crypto from 'crypto';

import connectSessionKnex from 'connect-session-knex';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import passport from 'passport';
import { BasicStrategy } from 'passport-http';
import { Strategy as LocalStrategy } from 'passport-local';

import { database } from '@nangohq/database';
import { pbkdf2, userService } from '@nangohq/shared';
import { baseUrl, flagHasAuth, isBasicAuthEnabled, PBKDF2_ITERATIONS } from '@nangohq/utils';

import { getSessionSigningToken } from '../utils/signingTokens.js';

import type { StoreFactory } from 'connect-session-knex';
import type express from 'express';
import type { Knex } from 'knex';

const SESSION_TABLE = '_nango_sessions';

// @ts-expect-error types are wrong
const KnexSessionStore = connectSessionKnex(session) as StoreFactory;

const sessionStore = new KnexSessionStore({
    knex: database.knex,
    tablename: SESSION_TABLE,
    sidfieldname: 'sid'
});

let passportConfigured = false;

/**
 * Delete a user's web sessions, e.g. after a password change so that other
 * devices/browsers are forced to re-authenticate. Passport stores the
 * serialized user at `sess.passport.user`.
 */
export async function deleteUserSessions(userId: number, { trx }: { trx?: Knex } = {}): Promise<void> {
    await (trx ?? database.knex)
        .from(SESSION_TABLE)
        .whereRaw(`sess->'passport'->'user'->>'id' = ?`, [String(userId)])
        .delete();
}

export function setupAuth(app: express.Router) {
    app.use(cookieParser());

    app.use(
        session({
            secret: getSessionSigningToken(),
            resave: false,
            saveUninitialized: false,
            store: sessionStore,
            name: 'nango_session',
            unset: 'destroy',
            cookie: baseUrl.startsWith('https')
                ? { maxAge: 7 * 24 * 60 * 60 * 1000, secure: true, path: '/', sameSite: 'none', httpOnly: true }
                : { maxAge: 7 * 24 * 60 * 60 * 1000, secure: false, path: '/', httpOnly: true },
            rolling: true
        })
    );

    app.use(passport.initialize());
    app.use(passport.session());

    // The dashboard session is mounted both on the private API and on the OAuth consent API.
    // Passport strategies and serializers are process-global, so configure them only once.
    if (passportConfigured) return;
    passportConfigured = true;

    if (flagHasAuth) {
        passport.use(
            // eslint-disable-next-line @typescript-eslint/no-misused-promises
            new LocalStrategy({ usernameField: 'email', passwordField: 'password' }, async function (
                email: string,
                password: string,
                cb: (error: any, user?: Express.User | false, options?: any) => void
            ) {
                if (!email) {
                    cb(null, false, { message: 'Email is required.' });
                    return;
                }
                // in the case of SSO, the password field is empty. Explicitly
                // check for this case to avoid a database query.
                if (!password) {
                    cb(null, false, { message: 'Password is required.' });
                    return;
                }

                const user = await userService.getUserByEmail(email);
                if (!user) {
                    cb(null, false, { message: 'Incorrect email or password.' });
                    return;
                }

                const proposedHashedPassword = await pbkdf2(password, user.salt, PBKDF2_ITERATIONS, 32, 'sha256');
                const actualHashedPassword = Buffer.from(user.hashed_password, 'base64');

                if (proposedHashedPassword.length !== actualHashedPassword.length || !crypto.timingSafeEqual(actualHashedPassword, proposedHashedPassword)) {
                    cb(null, false, { message: 'Incorrect email or password.' });
                    return;
                }

                if (!user.email_verified) {
                    cb(null, false, { code: 'email_not_verified', message: 'Email not verified.' });
                    return;
                }

                cb(null, user);
            })
        );
    } else {
        passport.use(
            new BasicStrategy(async function (username, password, done) {
                const user = await userService.getUserById(0);

                if (!isBasicAuthEnabled) {
                    done(null, user);
                    return;
                }

                if (username !== process.env['NANGO_DASHBOARD_USERNAME']) {
                    done(null, false);
                    return;
                }

                if (password !== process.env['NANGO_DASHBOARD_PASSWORD']) {
                    done(null, false);
                    return;
                }

                if (!user) {
                    done(null, false);
                    return;
                }

                done(null, user);
            })
        );
    }

    passport.serializeUser(function (user: Express.User, cb) {
        process.nextTick(function () {
            cb(null, {
                id: user.id,
                email: user.email,
                name: user.name,
                account_id: user.account_id,
                authenticated_at:
                    typeof user.authenticated_at === 'number' && Number.isFinite(user.authenticated_at) && user.authenticated_at > 0
                        ? user.authenticated_at
                        : Date.now() / 1000
            } as Express.User);
        });
    });

    passport.deserializeUser(function (user: Express.User, cb) {
        process.nextTick(function () {
            cb(null, user);
        });
    });
}
