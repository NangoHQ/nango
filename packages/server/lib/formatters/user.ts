import type { ApiUser, DBUser } from '@nangohq/types';

export function userToAPI(
    user: Pick<DBUser, 'id' | 'account_id' | 'email' | 'name' | 'uuid' | 'role' | 'environment_ids'>
): ApiUser {
    return {
        id: user.id,
        accountId: user.account_id,
        email: user.email,
        name: user.name,
        uuid: user.uuid,
        role: user.role,
        environmentIds: user.environment_ids ?? null
    };
}
