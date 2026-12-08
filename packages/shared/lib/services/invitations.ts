import * as uuid from 'uuid';

import db from '@nangohq/database';
import { Err, isEnterprise, normalizeEmail, Ok } from '@nangohq/utils';

import { roleColumnsForInsert } from './user.service.js';

import type { Knex } from '@nangohq/database';
import type { DBInvitation, Result, UserRole } from '@nangohq/types';

const INVITE_EMAIL_EXPIRATION = 7 * 24 * 60 * 60 * 1000;
const UNIX_EPOCH = new Date(0);

// NOTE: enterprise invitations using `NANGO_ADMIN_INVITE_TOKEN` as an invitation
// token generate a special synthetic invitation object, that is used to bypass
// the invitation validation constraints:
export const enterpriseAdminInvite: DBInvitation = {
    id: 1,
    email: '',
    name: '',
    account_id: 0,
    invited_by: 0,
    token: '',
    expires_at: UNIX_EPOCH,
    accepted: true,
    created_at: UNIX_EPOCH,
    updated_at: UNIX_EPOCH,
    role: 'administrator',
    environment_roles: null
};

export function isEnterpriseAdminInvitation(invitation: DBInvitation) {
    return invitation === enterpriseAdminInvite;
}

function isAdminInviteToken(token: string): boolean {
    return process.env['NANGO_ADMIN_INVITE_TOKEN'] === token;
}

export async function expirePreviousInvitations({ email, accountId, trx }: { email: string; accountId: number; trx: Knex }) {
    const result = await trx
        .from<DBInvitation>(`_nango_invited_users`)
        .where({
            account_id: accountId,
            accepted: false
        })
        .whereRaw('lower(email) = ?', [normalizeEmail(email)])
        .update({
            expires_at: new Date(),
            updated_at: new Date()
        });
    return result;
}

export async function inviteEmail({
    email,
    name,
    accountId,
    invitedByUserId,
    role,
    trx
}: {
    email: string;
    name: string;
    accountId: number;
    invitedByUserId: number;
    role: UserRole;
    trx: Knex;
}) {
    const token = uuid.v4();
    const expires_at = new Date(new Date().getTime() + INVITE_EMAIL_EXPIRATION);

    const result = await trx
        .from<DBInvitation>(`_nango_invited_users`)
        .insert({
            email: normalizeEmail(email),
            name,
            account_id: accountId,
            invited_by: invitedByUserId,
            token,
            expires_at,
            ...(roleColumnsForInsert(role) as Pick<DBInvitation, 'role' | 'environment_roles'>)
        })
        .returning('*');

    if (!result || result.length == 0 || result[0] == null) {
        return null;
    }

    return result[0];
}

export async function listInvitations({ accountId }: { accountId: number }): Promise<DBInvitation[]> {
    const date = new Date();

    const result = await db.knex
        .select('*')
        .from<DBInvitation>(`_nango_invited_users`)
        .where({ account_id: accountId, accepted: false })
        .whereRaw('expires_at > ?', date);

    return result || [];
}

export async function acceptInvitation(token: string) {
    return await db.knex.from<DBInvitation>(`_nango_invited_users`).where({ token }).update({ accepted: true, expires_at: new Date(), updated_at: new Date() });
}

export async function declineInvitation(token: string) {
    return await db.knex
        .from<DBInvitation>(`_nango_invited_users`)
        .where({ token })
        .update({ accepted: false, expires_at: new Date(), updated_at: new Date() });
}

export async function getInvitation(token: string): Promise<DBInvitation | null> {
    if (isEnterprise && isAdminInviteToken(token)) {
        return enterpriseAdminInvite;
    }

    const now = new Date();
    const result = await db.knex
        .select('*')
        .from<DBInvitation>(`_nango_invited_users`)
        .where({ token, accepted: false })
        .whereRaw('expires_at > ?', now)
        .first();

    return result || null;
}

export async function deleteExpiredInvitations({ limit, olderThan }: { limit: number; olderThan: number }): Promise<number> {
    const dateThreshold = new Date();
    dateThreshold.setDate(dateThreshold.getDate() - olderThan);

    return await db.knex
        .from<DBInvitation>('_nango_invited_users')
        .whereIn('id', function (sub) {
            sub.select('id').from<DBInvitation>('_nango_invited_users').where('expires_at', '<=', dateThreshold.toISOString()).limit(limit);
        })
        .delete();
}

export class InvitationNotFoundError extends Error {
    public readonly code = 'not_found';

    constructor() {
        super('Invitation does not exist or is expired');
    }
}

export function validateInvitation(invitation: DBInvitation | null, expectedEmail: string): Result<DBInvitation, InvitationNotFoundError> {
    if (!invitation) {
        return Err(new InvitationNotFoundError());
    }

    if (isEnterpriseAdminInvitation(invitation) || normalizeEmail(invitation.email) === normalizeEmail(expectedEmail)) {
        return Ok(invitation);
    }

    return Err(new InvitationNotFoundError());
}
