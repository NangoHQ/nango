import { ArrowUpRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { isEnvironmentRole } from '@nangohq/authz';

import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { useMeta } from '@/hooks/useMeta';
import { SELF_HOSTED_UPGRADE_URL } from '@/hooks/usePlan';
import { globalEnv } from '@/utils/env';
import { openSupportChat } from '@/utils/support';

import type { Role } from '@nangohq/types';

export const roles: { value: Role; label: string; description: string }[] = [
    { value: 'administrator', label: 'Account admin', description: 'Full access to all environments, the team, billing and environment management.' },
    {
        value: 'production_support',
        label: 'Support',
        description: 'Read-only access of non-sensitive data in production environments.'
    },
    { value: 'development_full_access', label: 'Contributor', description: 'Full access to non-production environments.' },
    {
        value: 'environment_admin',
        label: 'Environment admin',
        description: 'Full access to the selected environments. No team, billing or environment management.'
    },
    {
        value: 'environment_reader',
        label: 'Environment read-only (all data)',
        description: 'Read-only access to the selected environments, including connection credentials and environment variables. API keys stay hidden.'
    },
    {
        value: 'environment_viewer',
        label: 'Environment read-only (no credentials)',
        description: 'Read-only access to the selected environments, without secrets or credentials.'
    }
];

export const RoleSelect: React.FC<{
    value: Role;
    onChange: (value: Role) => void;
    hasRBAC?: boolean;
    triggerClassName?: string;
}> = ({ value, onChange, hasRBAC = true, triggerClassName = 'w-40' }) => {
    const navigate = useNavigate();
    const { data: meta } = useMeta();
    // Environment roles roll out behind a feature flag. While it's off they stay listed, disabled, with a way to ask for them.
    const environmentRolesBlocked = meta?.data.environmentRoles !== 'enabled';
    const showEnvironmentRolesNotice = hasRBAC && meta?.data.environmentRoles === 'not_available';

    return (
        <Select
            value={value}
            onValueChange={(nextValue) => {
                if (nextValue === 'contact-environment-roles') {
                    openSupportChat();
                    return;
                }
                if (nextValue === 'upgrade-rbac') {
                    if (globalEnv.isHosted) {
                        window.open(SELF_HOSTED_UPGRADE_URL, '_blank', 'noopener,noreferrer');
                    } else {
                        void navigate('/team/billing#plans');
                    }
                    return;
                }

                onChange(nextValue as Role);
            }}
        >
            <SelectTrigger className={triggerClassName}>
                <SelectValue placeholder="Select a role">{roles.find((r) => r.value === value)?.label}</SelectValue>
            </SelectTrigger>
            <SelectContent align="start" className="p-0">
                {roles.map(({ value: v, label, description }) => {
                    const locked = (!hasRBAC && v !== 'administrator') || (isEnvironmentRole(v) && environmentRolesBlocked);
                    return (
                        <SelectItem key={v} value={v} className="h-fit p-2 pr-6" disabled={locked}>
                            <div className="flex min-w-0 flex-col gap-1">
                                <span className="text-text-strong text-body-medium-regular">{label}</span>
                                <p className="text-text-secondary text-body-small-regular whitespace-normal">{description}</p>
                            </div>
                        </SelectItem>
                    );
                })}
                {showEnvironmentRolesNotice && (
                    <>
                        <SelectSeparator />
                        <SelectItem value="contact-environment-roles" className="h-fit p-2 pr-6">
                            <span className="text-text-secondary text-body-small-regular whitespace-normal">
                                Environment roles aren&apos;t available for your team yet.{' '}
                                <span className="text-text-link inline-flex items-center gap-0.5">
                                    Contact us
                                    <ArrowUpRight className="size-3.5" />
                                </span>
                            </span>
                        </SelectItem>
                    </>
                )}
                {!hasRBAC && (
                    <>
                        <SelectSeparator />
                        <SelectItem value="upgrade-rbac" className="h-fit p-2 pr-6">
                            <span className="text-text-secondary text-body-small-regular whitespace-normal">
                                {globalEnv.isHosted ? (
                                    <>
                                        Roles other than Account admin need Enterprise or Nango Cloud.{' '}
                                        <span className="text-text-link inline-flex items-center gap-0.5">
                                            Contact us
                                            <ArrowUpRight className="size-3.5" />
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        Add the <span className="text-text-link">Growth add-on</span> to use roles other than Account admin.
                                    </>
                                )}
                            </span>
                        </SelectItem>
                    </>
                )}
            </SelectContent>
        </Select>
    );
};
