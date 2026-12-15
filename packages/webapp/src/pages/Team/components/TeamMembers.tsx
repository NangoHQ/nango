import { ArrowUpRight, Ellipsis, ExternalLink, Trash2, TriangleAlert, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { fromSingleRole, hasEnvironmentRoles, isEnvironmentRole, toSingleRole } from '@nangohq/authz';
import {
    Badge,
    Button,
    Dialog,
    DialogBody,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    Field,
    FieldLabel,
    IconButton,
    Input,
    LinkButton
} from '@nangohq/design-system';

import { DocsIconLink } from '@/components/patterns/DocsIconLink';
import { PermissionGate } from '@/components/patterns/PermissionGate';
import { Dot } from '@/components/ui/Dot';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import { StatusWithIcon } from '@/components/ui/StatusWithIcon';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { useDeleteInvite } from '@/hooks/useInvite';
import { useMeta } from '@/hooks/useMeta';
import { usePermissions } from '@/hooks/usePermissions';
import { planHasRbac, SELF_HOSTED_UPGRADE_URL, useApiGetCurrentPlan } from '@/hooks/usePlan';
import { useToast } from '@/hooks/useToast';
import { useUser } from '@/hooks/useUser';
import { globalEnv } from '@/utils/env';
import { useDeleteTeamUser, usePatchTeamUser, useTeam } from '../../../hooks/useTeam';
import { useStore } from '../../../store';
import { ENVIRONMENT_GROUP_LABELS, EnvironmentAccessSelect } from './EnvironmentAccessSelect';
import { roles, RoleSelect } from './RoleSelect';

import type { ApiInvitation, ApiTeamUser, ApiUser, EnvironmentScope, Role } from '@nangohq/types';

const ENVIRONMENT_ROLES_UNAVAILABLE = "Environment roles aren't available for your team yet. Choose another role, or contact us to enable them.";

const EditRoleDialog: React.FC<{ user: ApiUser; onClose: () => void }> = ({ user, onClose }) => {
    const env = useStore((state) => state.env);
    const { toast } = useToast();
    const current = toSingleRole(user.role);
    const [role, setRole] = useState<Role>(current.role);
    const [environments, setEnvironments] = useState<EnvironmentScope>(current.environments);
    const { mutateAsync: patchTeamUser, isPending } = usePatchTeamUser(env);
    const { data: currentPlan } = useApiGetCurrentPlan(env);
    const hasRBAC = planHasRbac(currentPlan?.data);

    const { data: meta } = useMeta();
    const needsEnvironments = isEnvironmentRole(role) && Array.isArray(environments) && environments.length === 0;
    // A member can still hold an environment role after its flag is turned off. The server then rejects any save
    // that keeps one, so only a change to another role can go through.
    const environmentRolesBlocked = isEnvironmentRole(role) && meta?.data.environmentRoles !== 'enabled';

    const onSubmit = async () => {
        if (needsEnvironments || environmentRolesBlocked) {
            return;
        }
        const nextRole = fromSingleRole(role, sortedScope(environments));
        if (!nextRole) {
            return;
        }
        if (JSON.stringify(nextRole) === JSON.stringify(fromSingleRole(current.role, sortedScope(current.environments)))) {
            onClose();
            return;
        }
        try {
            await patchTeamUser({ id: user.id, role: nextRole });
            toast({ title: `${user.name}'s role has been updated`, variant: 'success' });
            onClose();
        } catch {
            toast({ title: 'Failed to update role', variant: 'error' });
        }
    };

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Edit role</DialogTitle>
                    <DialogDescription>
                        Manage access level and permissions.{' '}
                        <LinkButton asChild tone="neutral" size="lg">
                            <a href="https://nango.dev/docs/guides/platform/security#team-and-roles" target="_blank" rel="noopener noreferrer">
                                Learn more
                                <ExternalLink />
                            </a>
                        </LinkButton>
                    </DialogDescription>
                </DialogHeader>

                <DialogBody>
                    <div className="flex flex-col gap-4">
                        <Field>
                            <FieldLabel htmlFor="edit-role-email">Email address</FieldLabel>
                            <Input id="edit-role-email" type="email" value={user.email} disabled />
                        </Field>
                        <Field>
                            <FieldLabel>Role</FieldLabel>
                            <RoleSelect value={role} onChange={setRole} hasRBAC={hasRBAC} triggerClassName="w-full" />
                        </Field>
                        {hasRBAC && isEnvironmentRole(role) && (
                            <Field>
                                <FieldLabel>Environments</FieldLabel>
                                <PermissionGate condition={!environmentRolesBlocked} message={ENVIRONMENT_ROLES_UNAVAILABLE} asChild>
                                    {() => (
                                        <div className="w-full">
                                            <EnvironmentAccessSelect
                                                role={role}
                                                value={environments}
                                                onChange={setEnvironments}
                                                disabled={environmentRolesBlocked}
                                            />
                                        </div>
                                    )}
                                </PermissionGate>
                                <p className="text-text-secondary text-body-small-regular">
                                    This role applies only in the selected environments. Only a group of environments includes new ones automatically.
                                </p>
                            </Field>
                        )}
                    </div>
                </DialogBody>
                <DialogFooter>
                    <DialogClose asChild>
                        <Button variant="outline" size="sm">
                            Cancel
                        </Button>
                    </DialogClose>
                    <PermissionGate condition={!environmentRolesBlocked} message={ENVIRONMENT_ROLES_UNAVAILABLE} asChild>
                        {(allowed) => (
                            <span>
                                <Button variant="primary" size="sm" onClick={onSubmit} loading={isPending} disabled={!allowed || needsEnvironments}>
                                    Save changes
                                </Button>
                            </span>
                        )}
                    </PermissionGate>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export const TeamMembers: React.FC = () => {
    const env = useStore((state) => state.env);
    const { confirm, DialogComponent } = useConfirmDialog();
    const { toast } = useToast();

    const { data } = useTeam(env);
    const { user: me } = useUser();
    const { mutateAsync: deleteTeamUser } = useDeleteTeamUser(env);
    const { mutateAsync: cancelInvitation } = useDeleteInvite(env);
    const { data: currentPlan } = useApiGetCurrentPlan(env);
    const hasRBAC = planHasRbac(currentPlan?.data);

    const [editingUser, setEditingUser] = useState<ApiUser | null>(null);

    const allUsers: ((ApiTeamUser & { is_invitation: false }) | (ApiInvitation & { is_invitation: true }))[] = useMemo(
        () =>
            [
                ...(data?.data.users || []).map((u) => ({ ...u, is_invitation: false as const })),
                ...(data?.data.invitedUsers || []).map((u) => ({ ...u, is_invitation: true as const }))
            ].sort((a, b) => a.email.localeCompare(b.email)),
        [data]
    );

    const { can } = usePermissions();
    const canManageTeam = can('account:team:update');

    const onRemoveUser = async (user: ApiUser) => {
        try {
            await deleteTeamUser({ id: user.id });
            toast({ title: `${user.name} has been removed from the team`, variant: 'success' });
        } catch {
            toast({ title: 'Failed to remove user', variant: 'error' });
        }
    };

    const onCancelInvitation = async (invitation: ApiInvitation) => {
        try {
            await cancelInvitation({ email: invitation.email });
            toast({ title: `Invitation for ${invitation.email} has been cancelled`, variant: 'success' });
        } catch {
            toast({ title: 'Failed to cancel invitation', variant: 'error' });
        }
    };

    return (
        <div className="flex flex-col gap-3">
            <h3 className="text-text-strong text-ds-md font-ds-medium leading-ds-normal">Team members</h3>
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>
                            <div className="inline-flex items-center gap-0.5">
                                <span>Role</span>
                                <DocsIconLink
                                    href="https://nango.dev/docs/guides/platform/security#team-and-roles"
                                    label="Team roles and permissions documentation"
                                />
                            </div>
                        </TableHead>
                        <TableHead>2FA</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">{/* Actions */}</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {allUsers?.map((user) => (
                        <TableRow key={user.id}>
                            {/* Invited users have no name yet — their name is just the email, so show a muted dash instead of duplicating it. */}
                            <TableCell>{user.is_invitation ? <span className="text-text-secondary">–</span> : user.name}</TableCell>

                            <TableCell>{user.email}</TableCell>

                            <TableCell>
                                <div className="inline-flex items-center gap-2">
                                    <RoleBadge role={toSingleRole(user.role).role} />
                                    {hasRBAC && hasEnvironmentRoles(user.role) && (
                                        <EnvironmentAccessBadge environments={toSingleRole(user.role).environments} />
                                    )}
                                    {!hasRBAC && user.role !== 'administrator' && (
                                        <Popover>
                                            <PopoverTrigger asChild>
                                                <button type="button" aria-label="Role access warning" className="focus-default rounded-ds-xs">
                                                    <StatusWithIcon variant="warning">
                                                        <TriangleAlert />
                                                    </StatusWithIcon>
                                                </button>
                                            </PopoverTrigger>
                                            <PopoverContent
                                                side="bottom"
                                                align="start"
                                                className="flex w-72 flex-col gap-3 rounded-ds-sm border-ds-hairline border-border-muted bg-surface-overlay p-3 shadow-lg"
                                            >
                                                <div className="flex items-start justify-between gap-3">
                                                    <p className="text-body-medium-medium text-text-strong">Role access changed</p>
                                                    <PopoverClose asChild>
                                                        <IconButton variant="ghost" size="sm" inline label="Close role access warning">
                                                            <X />
                                                        </IconButton>
                                                    </PopoverClose>
                                                </div>
                                                {globalEnv.isHosted ? (
                                                    <p className="text-body-small-regular text-text-secondary">
                                                        This role is treated as Account admin. Roles need Enterprise or Nango Cloud.{' '}
                                                        <LinkButton asChild size="sm">
                                                            <a href={SELF_HOSTED_UPGRADE_URL} target="_blank" rel="noopener noreferrer">
                                                                Contact us
                                                                <ArrowUpRight />
                                                            </a>
                                                        </LinkButton>
                                                    </p>
                                                ) : (
                                                    <p className="text-body-small-regular text-text-secondary">
                                                        This role is treated as Account admin.{' '}
                                                        <LinkButton asChild size="sm">
                                                            <Link to="/team/billing#plans">Add the Growth add-on</Link>
                                                        </LinkButton>{' '}
                                                        to apply this role.
                                                    </p>
                                                )}
                                            </PopoverContent>
                                        </Popover>
                                    )}
                                </div>
                            </TableCell>

                            <TableCell>
                                {user.is_invitation ? (
                                    <span className="text-text-secondary">—</span>
                                ) : user.mfaEnabled ? (
                                    <Badge variant="success">Enabled</Badge>
                                ) : (
                                    <Badge variant="ghost">Disabled</Badge>
                                )}
                            </TableCell>

                            <TableCell>
                                {user.is_invitation ? (
                                    <div className="inline-flex items-center gap-2 text-text-secondary">
                                        <Dot className="bg-status-warning-icon" /> Invited
                                    </div>
                                ) : (
                                    <div className="inline-flex items-center gap-2 text-text-strong">
                                        <Dot className="bg-status-success-icon" /> Active
                                    </div>
                                )}
                            </TableCell>

                            <TableCell className="text-right">
                                {me?.email === user.email ? null : (
                                    <DropdownMenu modal={false}>
                                        <PermissionGate condition={canManageTeam}>
                                            {(allowed) => (
                                                <DropdownMenuTrigger asChild disabled={!allowed}>
                                                    <IconButton variant="ghost" size="sm" disabled={!allowed} label="Member actions">
                                                        <Ellipsis />
                                                    </IconButton>
                                                </DropdownMenuTrigger>
                                            )}
                                        </PermissionGate>
                                        <DropdownMenuContent align="end">
                                            {!user.is_invitation && <DropdownMenuItem onSelect={() => setEditingUser(user)}>Edit role</DropdownMenuItem>}

                                            {/* Remove user */}
                                            {!user.is_invitation && (
                                                <DropdownMenuItem
                                                    onSelect={() =>
                                                        confirm({
                                                            size: 'sm',
                                                            icon: <Trash2 />,
                                                            title: 'Remove user',
                                                            description: `Are you sure you want to remove ${user.name} from the team?`,
                                                            onConfirm: () => onRemoveUser(user),
                                                            confirmButtonText: 'Remove',
                                                            confirmVariant: 'danger'
                                                        })
                                                    }
                                                >
                                                    <span className="text-status-danger-text">Remove user</span>
                                                </DropdownMenuItem>
                                            )}

                                            {/* Cancel invitation */}
                                            {user.is_invitation && (
                                                <DropdownMenuItem
                                                    onSelect={() =>
                                                        confirm({
                                                            size: 'sm',
                                                            icon: <Trash2 />,
                                                            title: 'Revoke invitation',
                                                            description: `Are you sure you want to revoke the invitation for ${user.email}?`,
                                                            onConfirm: () => onCancelInvitation(user),
                                                            confirmButtonText: 'Revoke',
                                                            confirmVariant: 'danger'
                                                        })
                                                    }
                                                >
                                                    <span className="text-status-danger-text">Revoke invitation</span>
                                                </DropdownMenuItem>
                                            )}
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                )}
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>

            {DialogComponent}
            {editingUser && <EditRoleDialog user={editingUser} onClose={() => setEditingUser(null)} />}
        </div>
    );
};

const EnvironmentAccessBadge: React.FC<{ environments: EnvironmentScope }> = ({ environments }) => {
    const { data: meta } = useMeta();
    if (!Array.isArray(environments)) {
        return <Badge variant="outline">{ENVIRONMENT_GROUP_LABELS[environments]}</Badge>;
    }
    // Wait for the environments to load before naming them.
    if (!meta) {
        return null;
    }
    const names = meta.data.environments.filter((env) => environments.includes(env.id)).map((env) => env.name);
    // Deleting an environment removes it from roles, so a role can be left with none: it gives access to nothing.
    return <Badge variant="outline">{names.length > 0 ? names.join(', ') : 'No environments'}</Badge>;
};

function sortedScope(environments: EnvironmentScope): EnvironmentScope {
    return Array.isArray(environments) ? [...environments].sort((a, b) => a - b) : environments;
}

export const RoleBadge: React.FC<{ role: Role }> = ({ role }) => {
    return <Badge variant="outline">{roles.find(({ value }) => value === role)?.label ?? 'Account admin'}</Badge>;
};
