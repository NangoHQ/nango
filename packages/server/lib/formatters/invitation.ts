import { requireUserRole } from './user.js';

import type { ApiInvitation, DBInvitation } from '@nangohq/types';

export function invitationToApi({ token, role, environment_roles, ...rest }: DBInvitation): ApiInvitation {
    return {
        ...rest,
        role: requireUserRole({ id: rest.id, role, environment_roles }),
        created_at: rest.created_at.toISOString(),
        updated_at: rest.updated_at.toISOString()
    };
}
