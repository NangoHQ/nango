import * as z from 'zod';

import { isEnvironmentRole } from '@nangohq/authz';
import { productTracking, userService } from '@nangohq/shared';
import { requireEmptyQuery, roles, zodErrorToHTTP } from '@nangohq/utils';

import { asyncWrapper } from '../../../../utils/asyncWrapper.js';
import { environmentIdsMessage, environmentRolesEnabled, hasRbac, resolveEnvironmentIds } from '../../../../utils/rbac.js';

import type { PatchTeamUser } from '@nangohq/types';

const paramValidation = z
    .object({
        id: z.coerce.number()
    })
    .strict();

const bodyValidation = z
    .object({
        role: z.enum(roles),
        environment_ids: z.array(z.number().int().positive()).max(100).nullable().optional()
    })
    .strict();

export const patchTeamUser = asyncWrapper<PatchTeamUser>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req, { withEnv: true });
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const paramVal = paramValidation.safeParse(req.params);
    if (!paramVal.success) {
        res.status(400).send({ error: { code: 'invalid_uri_params', errors: zodErrorToHTTP(paramVal.error) } });
        return;
    }

    const bodyVal = bodyValidation.safeParse(req.body);
    if (!bodyVal.success) {
        res.status(400).send({ error: { code: 'invalid_body', errors: zodErrorToHTTP(bodyVal.error) } });
        return;
    }

    const { account, user: me, plan } = res.locals;
    const params: PatchTeamUser['Params'] = paramVal.data;
    const body: PatchTeamUser['Body'] = bodyVal.data;

    const hasRbacRes = await hasRbac({ accountId: account.id, plan });
    if (hasRbacRes.isErr()) {
        res.status(500).send({ error: { code: 'server_error', message: 'Failed to check RBAC' } });
        return;
    }

    if (!hasRbacRes.value && body.role !== 'administrator') {
        res.status(403).send({ error: { code: 'feature_disabled', message: 'Role-based access control requires the Growth add-on' } });
        return;
    }

    const user = await userService.getUserByIdAndAccountId(params.id, account.id);
    if (!user) {
        res.status(400).send({ error: { code: 'user_not_found' } });
        return;
    }

    // Prevent self-demotion — since only admins can change roles,
    // blocking self-change guarantees at least one admin remains.
    if (user.id === me.id) {
        res.status(400).send({ error: { code: 'forbidden_self_demotion', message: 'You cannot change your own role' } });
        return;
    }

    if (isEnvironmentRole(body.role) && !(await environmentRolesEnabled(account))) {
        res.status(403).send({ error: { code: 'feature_disabled', message: 'Environment roles are not available for this team' } });
        return;
    }

    // Omitted keeps the current list, unless the new role can't hold one.
    const requestedEnvironmentIds = body.environment_ids === undefined ? (isEnvironmentRole(body.role) ? user.environment_ids : null) : body.environment_ids;
    const environmentIdsRes = await resolveEnvironmentIds({
        accountId: account.id,
        role: body.role,
        environmentIds: requestedEnvironmentIds,
        alreadyHeld: user.environment_ids
    });
    if (!environmentIdsRes.ok) {
        res.status(400).send({ error: { code: environmentIdsRes.error, message: environmentIdsMessage[environmentIdsRes.error] } });
        return;
    }

    const updated = await userService.update({ id: user.id, role: body.role, environment_ids: environmentIdsRes.environmentIds });
    if (!updated) {
        res.status(500).send({ error: { code: 'server_error', message: 'Failed to update user role' } });
        return;
    }
    if (user.role !== body.role) {
        productTracking.track({ name: 'team:user_update', eventProperties: { previous_role: user.role, role: body.role } });
    }

    res.status(200).send({
        data: { success: true }
    });
});
