import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
    auditMemberInviteAccepted,
    auditMemberInvited,
    auditMemberInviteDeclined,
    auditMemberInviteRevoked,
    auditMemberRoleChanged
} from './member.middleware.js';
import {
    fakeReq,
    fakeRes,
    getAccountByIdMock,
    getInvitationMock,
    getPlanSafeMock,
    getUserByIdAndAccountIdMock,
    installAuditMockDefaults,
    locals,
    recordMock,
    resetAuditMocks,
    runAudit
} from './testing.js';

vi.mock('../../audit.js', async (importOriginal) => (await import('./testing.js')).auditModuleMock(importOriginal as never));
vi.mock('@nangohq/shared', async (importOriginal) => (await import('./testing.js')).sharedModuleMock(importOriginal as never));

describe('member audit middleware (unit)', () => {
    beforeEach(() => {
        installAuditMockDefaults();
        // invite accept/decline resolve the audited account from the invitation (see AuditSpec.account).
        getInvitationMock.mockReset().mockResolvedValue({ account_id: 100, email: 'dev@example.com', role: 'administrator' });
        getAccountByIdMock.mockReset().mockResolvedValue({ id: 100, uuid: 'inviting-acc-uuid', name: 'Inviting Team' });
    });

    afterEach(() => {
        resetAuditMocks();
    });

    it('member invited: one target per email, account-scoped (environment null)', async () => {
        const req = fakeReq({ body: { emails: ['alice@example.com', 'bob@example.com'], role: 'administrator' } });
        const event = await runAudit(auditMemberInvited, req, fakeRes(locals));
        expect(event).toMatchObject({
            resource: 'member',
            action: 'invited',
            outcome: 'success',
            accountId: 42,
            scope: 'account',
            environment: null,
            actor: { type: 'user', id: '7', display: 'dev@example.com' },
            targets: [
                { type: 'member', id: 'alice@example.com', display: 'alice@example.com' },
                { type: 'member', id: 'bob@example.com', display: 'bob@example.com' }
            ],
            metadata: { role: 'administrator' }
        });
    });

    it('member invited: a non-string role is omitted rather than recorded', async () => {
        const req = fakeReq({ body: { emails: ['alice@example.com'], role: { admin: true } } });
        const event = await runAudit(auditMemberInvited, req, fakeRes(locals));
        expect(event).toMatchObject({ resource: 'member', action: 'invited', accountId: 42, scope: 'account', environment: null });
        expect(event?.metadata).toBeUndefined();
    });

    it('member invited: records environment roles', async () => {
        const role = [{ role: 'environment_viewer', environments: [9, 11] }];
        const req = fakeReq({ body: { emails: ['alice@example.com'], role } });
        const event = await runAudit(auditMemberInvited, req, fakeRes(locals));
        expect(event?.metadata).toEqual({ role });
    });

    it.each([
        ['an empty list', [{ role: 'environment_viewer', environments: [] }]],
        ['a decimal id', [{ role: 'environment_viewer', environments: [9.5] }]],
        ['a non-positive id', [{ role: 'environment_viewer', environments: [0] }]],
        ['an account-wide role name', [{ role: 'administrator', environments: [9] }]],
        ['more than 100 ids', [{ role: 'environment_viewer', environments: Array.from({ length: 101 }, (_, i) => i + 1) }]]
    ])('member invited: %s is not recorded', async (_name, role) => {
        const req = fakeReq({ body: { emails: ['alice@example.com'], role } });
        const event = await runAudit(auditMemberInvited, req, fakeRes(locals));
        expect(event?.metadata).toBeUndefined();
    });

    it('role changed: records environment roles on both sides of the change', async () => {
        const fromRole = [{ role: 'environment_viewer', environments: [9] }];
        const toRole = [{ role: 'environment_admin', environments: 'non-production' }];
        getUserByIdAndAccountIdMock.mockReset().mockResolvedValue({ id: 12, email: 'member@example.com', role: null, environment_roles: fromRole });
        const req = fakeReq({ params: { id: '12' }, body: { role: toRole } });
        const event = await runAudit(auditMemberRoleChanged, req, fakeRes(locals));
        expect(getUserByIdAndAccountIdMock).toHaveBeenCalledWith(12, 42);
        expect(event).toMatchObject({
            resource: 'member',
            action: 'role_changed',
            targets: [{ type: 'member', id: '12', display: 'member@example.com' }],
            metadata: { fromRole, toRole }
        });
    });

    it('role changed: records a move from environment roles to an account-wide role', async () => {
        const fromRole = [{ role: 'environment_reader', environments: 'production' }];
        getUserByIdAndAccountIdMock.mockReset().mockResolvedValue({ id: 12, email: 'member@example.com', role: null, environment_roles: fromRole });
        const req = fakeReq({ params: { id: '12' }, body: { role: 'administrator' } });
        const event = await runAudit(auditMemberRoleChanged, req, fakeRes(locals));
        expect(event?.metadata).toEqual({ fromRole, toRole: 'administrator' });
    });

    it('role changed: a failed lookup of the current role still records the event, without it', async () => {
        getUserByIdAndAccountIdMock.mockReset().mockRejectedValue(new Error('db down'));
        const req = fakeReq({ params: { id: '12' }, body: { role: 'administrator' } });
        const event = await runAudit(auditMemberRoleChanged, req, fakeRes(locals));
        expect(event?.metadata).toEqual({ toRole: 'administrator' });
    });

    it('invite revoked: the revoked email is the target, account-scoped', async () => {
        const req = fakeReq({ body: { email: 'revoke-me@example.com' } });
        const event = await runAudit(auditMemberInviteRevoked, req, fakeRes(locals));
        expect(event).toMatchObject({
            resource: 'member',
            action: 'invite_revoked',
            outcome: 'success',
            accountId: 42,
            scope: 'account',
            environment: null,
            targets: [{ type: 'member', id: 'revoke-me@example.com', display: 'revoke-me@example.com' }]
        });
    });

    it('invite accepted: recorded under the inviting team, actor and target are the accepting member', async () => {
        const req = fakeReq({ params: { id: 'invite-token' } });
        const event = await runAudit(auditMemberInviteAccepted, req, fakeRes(locals));
        expect(getInvitationMock).toHaveBeenCalledWith('invite-token');
        expect(event).toMatchObject({
            resource: 'member',
            action: 'invite_accepted',
            outcome: 'success',
            // The inviting team (from the invitation), not the accepter's own account (42).
            accountId: 100,
            scope: 'account',
            environment: null,
            actor: { type: 'user', id: '7', display: 'dev@example.com' },
            targets: [{ type: 'member', id: '7', display: 'dev@example.com' }]
        });
    });

    it('invite accepted: the entitlement is resolved for the inviting team, not the caller account', async () => {
        // The caller is account 42; the invitation attributes the event to team 100. The gate has to read
        // team 100's entitlement, so the plan lookup must be for that account and not the caller's.
        const req = fakeReq({ params: { id: 'invite-token' } });
        const event = await runAudit(auditMemberInviteAccepted, req, fakeRes(locals));
        expect(event).toMatchObject({ resource: 'member', action: 'invite_accepted', accountId: 100 });
        expect(getPlanSafeMock).toHaveBeenCalledWith(expect.anything(), { accountId: 100 });
    });

    it('invite declined: recorded under the inviting team, actor and target are the declining member', async () => {
        const req = fakeReq({ params: { id: 'invite-token' } });
        const event = await runAudit(auditMemberInviteDeclined, req, fakeRes(locals));
        expect(event).toMatchObject({
            resource: 'member',
            action: 'invite_declined',
            outcome: 'success',
            accountId: 100,
            scope: 'account',
            environment: null,
            actor: { type: 'user', id: '7', display: 'dev@example.com' },
            targets: [{ type: 'member', id: '7', display: 'dev@example.com' }]
        });
    });

    it('invite accept for an unknown invitation records nothing (no account to attribute to)', async () => {
        getInvitationMock.mockResolvedValue(null);
        const req = fakeReq({ params: { id: 'missing-token' } });
        const res = fakeRes(locals);
        await new Promise<void>((resolve) => auditMemberInviteAccepted(req, res, () => resolve()));
        res.emit('finish');
        await new Promise((resolve) => setImmediate(resolve));
        expect(recordMock).not.toHaveBeenCalled();
    });

    it('failed invite acceptance (4xx): target still resolved from the session, outcome failure', async () => {
        const req = fakeReq({ params: { id: 'invite-token' } });
        const event = await runAudit(auditMemberInviteAccepted, req, fakeRes(locals, 400));
        expect(event).toMatchObject({
            resource: 'member',
            action: 'invite_accepted',
            outcome: 'failure',
            accountId: 100,
            scope: 'account',
            environment: null,
            targets: [{ type: 'member', id: '7', display: 'dev@example.com' }]
        });
    });
});
