import * as z from 'zod';

import { roleNames } from '@nangohq/authz';
import db from '@nangohq/database';
import { expirePreviousInvitations, inviteEmail, productTracking, userService } from '@nangohq/shared';
import { requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { envs } from '../../../env.js';
import { sendInviteEmail } from '../../../helpers/email.js';
import { asyncWrapper } from '../../../utils/asyncWrapper.js';
import { environmentRolesEnabled, hasRbac, resolveUserRole, userRoleMessage, userRoleSchema } from '../../../utils/rbac.js';

import type { PostInvite } from '@nangohq/types';

const validation = z
    .object({
        emails: z.array(z.string().min(3).max(255).email()),
        role: userRoleSchema.optional()
    })
    .strict();

export const postInvite = asyncWrapper<PostInvite>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req, { withEnv: true });
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const val = validation.safeParse(req.body);
    if (!val.success) {
        res.status(400).send({
            error: { code: 'invalid_body', errors: zodErrorToHTTP(val.error) }
        });
        return;
    }

    const { account, user, plan } = res.locals;
    const body = val.data;
    const requestedRole = body.role ?? envs.DEFAULT_USER_ROLE;

    const hasRbacRes = await hasRbac({ accountId: account.id, plan });
    if (hasRbacRes.isErr()) {
        res.status(500).send({ error: { code: 'server_error', message: 'Failed to check RBAC' } });
        return;
    }

    if (!hasRbacRes.value && requestedRole !== 'administrator') {
        res.status(403).send({ error: { code: 'feature_disabled', message: 'Role-based access control requires the Growth add-on' } });
        return;
    }

    if (Array.isArray(requestedRole) && !(await environmentRolesEnabled(account))) {
        res.status(403).send({ error: { code: 'feature_disabled', message: 'Environment roles are not available for this team' } });
        return;
    }

    const roleRes = await resolveUserRole({ accountId: account.id, role: requestedRole });
    if (!roleRes.ok) {
        res.status(400).send({ error: { code: roleRes.error, message: userRoleMessage[roleRes.error] } });
        return;
    }
    const role = roleRes.role;

    const invited: string[] = [];
    for (const email of body.emails) {
        const existingUser = await userService.getUserByEmail(email);
        if (existingUser && existingUser.account_id === account.id) {
            continue;
        }

        const invitation = await db.knex.transaction(async (trx) => {
            await expirePreviousInvitations({ email, accountId: account.id, trx });

            return await inviteEmail({ email, name: email, accountId: account.id, invitedByUserId: user.id, role, trx });
        });
        if (!invitation) {
            res.status(500).json({
                error: { code: 'server_error', message: `Failed to invite ${email}` }
            });
            return;
        }

        await sendInviteEmail({ email, account, user, invitation, isExistingUser: !!existingUser });
        invited.push(email);
    }

    if (invited.length > 0) {
        productTracking.track({ name: 'team:user_invite', eventProperties: { role: roleNames(role).join(','), invite_count: invited.length } });
    }

    res.status(200).send({
        data: { invited }
    });
});
