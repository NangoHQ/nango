import type { ApiUser, DBUser } from '@nangohq/types';

export function userToAPI(
    user: Pick<DBUser, 'id' | 'account_id' | 'email' | 'name' | 'uuid' | 'role' | 'environment_ids' | 'getting_started_closed'>
): ApiUser {
    return {
        id: user.id,
        accountId: user.account_id,
        email: user.email,
        name: user.name,
        uuid: user.uuid,
        role: user.role,
        environmentIds: user.environment_ids ?? null,
        gettingStartedClosed: user.getting_started_closed
    };
}
