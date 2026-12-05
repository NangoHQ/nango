import type { ApiEndpoint, ApiError } from '../api.js';
import type { AuditPolicy } from '../audit-trail/event.js';
import type { ApiInvitation, ApiTeam } from '../team/api.js';
import type { ApiUser } from '../user/api.js';
import type { Role } from '../user/db.js';

export type PostInvite = ApiEndpoint<{
    Audit: AuditPolicy<'member', 'invited', 'account'>;
    Method: 'POST';
    Path: '/api/v1/invite';
    Querystring: { env: string };
    /** environment_ids: required, non-empty, for environment roles, and not allowed for other roles. */
    Body: { emails: string[]; role?: Role; environment_ids?: number[] | undefined };
    Error: ApiError<'environment_ids_required' | 'environment_ids_not_allowed' | 'unknown_environment'>;
    Success: {
        data: { invited: string[] };
    };
}>;

export type DeleteInvite = ApiEndpoint<{
    Audit: AuditPolicy<'member', 'invite_revoked', 'account'>;
    Method: 'DELETE';
    Path: '/api/v1/invite';
    Querystring: { env: string };
    Body: { email: string };
    Success: {
        data: { success: boolean };
    };
}>;

export type GetInvite = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'GET';
    Path: '/api/v1/invite/:id';
    Params: { id: string };
    Success: {
        data: {
            invitedBy: ApiUser;
            invitation: ApiInvitation;
            newTeam: ApiTeam;
            newTeamUsers: number;
        };
    };
    Errors: ApiError<'not_found'>;
}>;

export type AcceptInvite = ApiEndpoint<{
    Audit: AuditPolicy<'member', 'invite_accepted', 'account'>;
    Method: 'POST';
    Path: '/api/v1/invite/:id';
    Params: { id: string };
    Success: {
        data: { success: boolean };
    };
}>;

export type DeclineInvite = ApiEndpoint<{
    Audit: AuditPolicy<'member', 'invite_declined', 'account'>;
    Method: 'DELETE';
    Path: '/api/v1/invite/:id';
    Params: { id: string };
    Success: {
        data: { success: boolean };
    };
}>;
