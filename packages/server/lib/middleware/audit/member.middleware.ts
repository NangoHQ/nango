import db from '@nangohq/database';
import { accountService, getInvitation, userService } from '@nangohq/shared';

import { makeAuditTarget as makeTarget, toAuditId as toId } from '../../audit.js';
import { Audit, auditable, resolveDisplay } from './auditable.js';
import { nonEmptyString, omitUndefined } from './input.js';
import { memberTarget } from './lookups.js';

import type { AuditTarget } from '@nangohq/audit';
import type { AcceptInvite, DeclineInvite, DeleteInvite, DeleteTeamUser, PatchTeamUser, PostInvite } from '@nangohq/types';
import type { Request } from 'express';

export const auditMemberInvited = auditable<PostInvite>({
    policy: Audit.auditable({ resource: 'member', action: 'invited', scope: 'account' }),
    // An invitee may not have an account at all, so the email is the only identity available.
    target: (req) =>
        Array.isArray(req.body.emails)
            ? req.body.emails.map((email) => makeTarget('member', email, email)).filter((t): t is AuditTarget => Boolean(t))
            : undefined,
    // An invite without a list has no limit, so there is nothing to record.
    metadata: (req) => omitUndefined({ role: nonEmptyString(req.body.role), environmentIds: environmentIdsMetadata(req.body.environment_ids) ?? undefined })
});

// Accept/decline run under webAuth, so the acting user IS the invited member — the actor is resolved
// from the session and the target email comes from locals, keeping the member identity (email)
// consistent with the invited/revoked events. The invite token (req.params.id) is not a member identity.
export const auditMemberInviteAccepted = auditable<AcceptInvite>({
    policy: Audit.auditable({ resource: 'member', action: 'invite_accepted', scope: 'account' }),
    account: invitingAccount,
    target: (_req, locals) => makeTarget('member', locals.user?.id, locals.user?.email)
});

export const auditMemberInviteDeclined = auditable<DeclineInvite>({
    policy: Audit.auditable({ resource: 'member', action: 'invite_declined', scope: 'account' }),
    account: invitingAccount,
    target: (_req, locals) => makeTarget('member', locals.user?.id, locals.user?.email)
});

export const auditMemberInviteRevoked = auditable<DeleteInvite>({
    policy: Audit.auditable({ resource: 'member', action: 'invite_revoked', scope: 'account' }),
    target: (req) => makeTarget('member', req.body.email, req.body.email)
});

export const auditMemberRoleChanged = auditable<PatchTeamUser>({
    policy: Audit.auditable({ resource: 'member', action: 'role_changed', scope: 'account' }),
    target: memberTarget,
    metadata: async (req, locals) => {
        const role = req.body.role;
        let fromRole: string | undefined;
        const id = toId(req.params.id);
        if (id && locals.account) {
            const accountId = locals.account.id;
            fromRole = await resolveDisplay('member', async () => {
                const user = await userService.getUserByIdAndAccountId(Number(id), accountId);
                return user?.role;
            });
        }
        return omitUndefined({
            toRole: nonEmptyString(role),
            fromRole: fromRole ? fromRole : undefined,
            // Changing someone to administrator clears their list even when none was sent.
            environmentIds:
                req.body.role === 'administrator' && req.body.environment_ids === undefined ? null : environmentIdsMetadata(req.body.environment_ids)
        });
    }
});

export const auditMemberRemoved = auditable<DeleteTeamUser>({
    policy: Audit.auditable({ resource: 'member', action: 'removed', scope: 'account' }),
    target: memberTarget
});

// Recorded under the inviting team (like invited/revoked), not the invitee's own account: locals.account
// is the accepter's pre-existing account, so resolve the target account from the invitation instead. The
// invite still exists here (resolved before the handler consumes it).
async function invitingAccount(req: Request<{ id: string }>): Promise<{ id: number; uuid: string } | undefined> {
    const invitation = await getInvitation(req.params.id);
    if (!invitation) {
        return undefined;
    }
    return (await accountService.getAccountById(db.knex, invitation.account_id)) ?? undefined;
}

/**
 * The requested environment list, as recorded on the audit event. null means the limit was removed,
 * matching how an empty list is stored.
 */
function environmentIdsMetadata(value: unknown): number[] | null | undefined {
    if (value === null || (Array.isArray(value) && value.length === 0)) {
        return null;
    }
    // Same rules as the endpoints, so an invalid list is never recorded.
    if (Array.isArray(value) && value.length <= 100 && value.every((id) => Number.isInteger(id) && (id as number) > 0)) {
        return value as number[];
    }
    return undefined;
}
