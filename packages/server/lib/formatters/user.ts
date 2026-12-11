import { userRoleFromColumns } from '@nangohq/authz';

import type { ApiUser, DBUser, UserRole } from '@nangohq/types';

export function userToAPI(
    user: Pick<DBUser, 'id' | 'account_id' | 'email' | 'name' | 'uuid' | 'role' | 'environment_roles' | 'getting_started_closed'>
): ApiUser {
    return {
        id: user.id,
        accountId: user.account_id,
        email: user.email,
        name: user.name,
        uuid: user.uuid,
        role: requireUserRole(user),
        gettingStartedClosed: user.getting_started_closed
    };
}

/** The database checks that every member and invitation holds a role, so a missing one is a bug, not a state to show. */
export function requireUserRole(row: Pick<DBUser, 'id' | 'role' | 'environment_roles'>): UserRole {
    const role = userRoleFromColumns(row);
    if (role === null) {
        throw new Error(`Row ${row.id} has no role`);
    }
    return role;
}
