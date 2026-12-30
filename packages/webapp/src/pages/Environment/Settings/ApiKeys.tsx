import { ArrowRight, ArrowUpRight, ChevronRight, CircleCheck, CircleX, Copy, KeyRound, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';

import {
    Alert,
    AlertActions,
    AlertButton,
    AlertDescription,
    AlertTitle,
    Badge,
    Button,
    CopyButton,
    copyText,
    Field,
    FieldError,
    InlineCode,
    Input,
    LinkButton,
    SecretInput
} from '@nangohq/design-system';

import { AllowedIpsInput, allowedIpsLabel, useAllowedIps, useApiKeyIpAllowlistAvailability } from '@/components/patterns/AllowedIpsInput';
import { CopyInput } from '@/components/patterns/CopyInput';
import { DestructiveActionModal } from '@/components/patterns/DestructiveActionModal';
import { PERMISSION_DENIED_REASON } from '@/components/patterns/PermissionGate';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { usePermissions } from '@/hooks/usePermissions';
import { formatRelativeTime } from '@/utils/dates';
import { useApiKeys, useCreateApiKey, useDeleteApiKey, useUpdateApiKey } from '../../../hooks/useApiKeys';
import { useEnvironment } from '../../../hooks/useEnvironment';
import { useToast } from '../../../hooks/useToast';
import { useStore } from '../../../store';
import { EXPIRY_CHOICES, getApiKeyExpiry, getChosenExpiry } from './api-key-expiry';
import { countSelectedScopes, ScopesPicker } from './components/ScopesPicker';
import { SettingsCard, SettingsCardSkeleton, SettingsRow } from './components/SettingsCard';
import { renameLegacyScopes } from './scope-logic';
import { apiErrorMessage, secretKeyEnvVar, settingsPath } from './utils';

import type { ApiKeyListItem } from '../../../hooks/useApiKeys';
import type { ApiKeyExpiry, ExpiryChoice } from './api-key-expiry';

const FULL_ACCESS = 'environment:*';

function formatFullDate(dateStr: string | null): string {
    if (!dateStr) return 'Never';
    return new Date(dateStr).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function formatShortDate(dateStr: string): string {
    return new Date(dateStr).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

const ListHead: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <TableHead className="h-7 px-3 type-label-caps text-text-muted">{children}</TableHead>
);

const ListCell: React.FC<{ title?: string; rowLinkLabel?: string; children: React.ReactNode }> = ({ title, rowLinkLabel, children }) => (
    <TableCell className="px-3" title={title} rowLinkLabel={rowLinkLabel}>
        {children}
    </TableCell>
);

function isFullAccess(scopes: string[]): boolean {
    return scopes.includes(FULL_ACCESS);
}

function accessLabel(scopes: string[]): string {
    if (isFullAccess(scopes)) return 'Full access';
    const count = countSelectedScopes(scopes);
    return `Custom · ${count} scope${count === 1 ? '' : 's'}`;
}

function sameScopes(a: string[], b: string[]): boolean {
    return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
}

const ExpiryBadge: React.FC<{ expiry: ApiKeyExpiry }> = ({ expiry }) => {
    switch (expiry.status) {
        case 'never':
            return null;
        case 'expired':
            return (
                <Badge variant="danger" shape="pill">
                    Expired
                </Badge>
            );
        case 'expiring_soon':
            return (
                <Badge variant="warning" shape="pill">
                    Expires {expiry.timeLeft}
                </Badge>
            );
        case 'active':
            return (
                <Badge variant="outline" shape="pill">
                    Expires {expiry.timeLeft}
                </Badge>
            );
    }
};

const ExpiryAlert: React.FC<{ expiry: ApiKeyExpiry; expiresAt: string | null; createKeyPath: string | null }> = ({ expiry, expiresAt, createKeyPath }) => {
    if (expiry.status !== 'expiring_soon' && expiry.status !== 'expired') {
        return null;
    }
    const expired = expiry.status === 'expired';
    return (
        <Alert variant={expired ? 'danger' : 'warning'} size="wide">
            {expired ? <CircleX /> : <TriangleAlert />}
            <AlertTitle>{expired ? `This API key expired on ${formatFullDate(expiresAt)}` : `This API key expires ${expiry.timeLeft}`}</AlertTitle>
            <AlertDescription>
                {expired
                    ? 'Requests using it are rejected. Create a new key, update your app, then delete this one.'
                    : `Create a new key and switch your app to it before ${formatFullDate(expiresAt)}.`}
            </AlertDescription>
            {createKeyPath && (
                <AlertActions>
                    <AlertButton asChild rightIcon={<ArrowUpRight />}>
                        <Link to={createKeyPath}>Create API key</Link>
                    </AlertButton>
                </AlertActions>
            )}
        </Alert>
    );
};

const KeyBreadcrumb: React.FC<{ current: string; onBack: () => void }> = ({ current, onBack }) => (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 type-text-medium-md text-text-strong">
        <button type="button" onClick={onBack} className="focus-default rounded-ds-xs type-text-regular-md text-text-secondary hover:text-text-default">
            API keys
        </button>
        <ChevronRight className="size-3.5 shrink-0 text-icon-muted" />
        <span aria-current="page" className="truncate">
            {current}
        </span>
    </nav>
);

const AccessFields: React.FC<{ scopes: string[]; onChange: (scopes: string[]) => void; readOnly: boolean; showEmptyError: boolean }> = ({
    scopes,
    onChange,
    readOnly,
    showEmptyError
}) => {
    const full = isFullAccess(scopes);
    return (
        <>
            <SettingsRow label="Access" htmlFor="key-access">
                <div>
                    <Select value={full ? 'full' : 'custom'} onValueChange={(v) => onChange(v === 'full' ? [FULL_ACCESS] : [])} disabled={readOnly}>
                        <SelectTrigger id="key-access" aria-label="Access" className="h-8 w-full">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="full">Full access</SelectItem>
                            <SelectItem value="custom">Custom</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </SettingsRow>
            {!full && (
                <div className="border-t border-border-muted pt-5">
                    <ScopesPicker selected={scopes} onChange={onChange} readOnly={readOnly} showEmptyError={showEmptyError} />
                </div>
            )}
        </>
    );
};

interface KeyPageProps {
    apiKey: ApiKeyListItem;
    env: string;
    onBack: () => void;
    canReadSecret: boolean;
    canManageKeys: boolean;
    canCreateKeys: boolean;
    canDeleteKeys: boolean;
}

const KeyPage: React.FC<KeyPageProps> = ({ apiKey, env, onBack, canReadSecret, canManageKeys, canCreateKeys, canDeleteKeys }) => {
    const expiry = getApiKeyExpiry(apiKey.expires_at);
    // An expired key no longer works, so editing it has no use.
    const canEdit = canManageKeys && expiry.status !== 'expired';
    const savedScopes = renameLegacyScopes(apiKey.scopes);
    const [scopes, setScopes] = useState<string[]>(savedScopes);
    const [name, setName] = useState(apiKey.display_name);
    const [allowedIpRows, setAllowedIpRows] = useState(apiKey.allowed_ips);
    const allowedIps = useAllowedIps(allowedIpRows, apiKey.allowed_ips);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const { mutateAsync: updateApiKey, isPending } = useUpdateApiKey(env);
    const { mutateAsync: deleteApiKey } = useDeleteApiKey(env);
    const { toast } = useToast();

    const nameChanged = name.trim() !== apiKey.display_name;
    const scopesChanged = !sameScopes(scopes, savedScopes);
    const nameError = name.trim() ? null : 'Give the key a name.';

    const onSave = async () => {
        try {
            await updateApiKey({
                keyId: apiKey.id,
                ...(nameChanged && { display_name: name.trim() }),
                ...(scopesChanged && { scopes }),
                ...(allowedIps.changed && { allowed_ips: allowedIps.entries })
            });
            toast({ title: 'API key updated', variant: 'success' });
        } catch (err) {
            toast({ title: apiErrorMessage(err, 'Failed to update API key'), variant: 'error' });
        }
    };

    const onDelete = async () => {
        try {
            await deleteApiKey(apiKey.id);
            toast({ title: 'API key deleted', variant: 'success' });
            onBack();
        } catch (err) {
            toast({ title: apiErrorMessage(err, 'Failed to delete API key'), variant: 'error' });
        }
    };

    return (
        <div className="flex max-w-205 flex-col gap-5">
            <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <KeyBreadcrumb current={apiKey.display_name} onBack={onBack} />
                    {canDeleteKeys && (
                        <DestructiveActionModal
                            title="Delete API key?"
                            description={
                                <>
                                    Any service using <strong className="text-text-strong">{apiKey.display_name}</strong> loses access immediately. This
                                    can&apos;t be undone.
                                </>
                            }
                            confirmationKeyword={apiKey.display_name}
                            confirmButtonText="Delete API key"
                            trigger={
                                <Button variant="danger-ghost" size="sm">
                                    <Trash2 />
                                    Delete API key
                                </Button>
                            }
                            onConfirm={onDelete}
                            open={deleteOpen}
                            onOpenChange={setDeleteOpen}
                        />
                    )}
                </div>
                <p className="type-text-regular-xs text-text-muted">
                    Created <span className="text-text-secondary">{formatFullDate(apiKey.created_at)}</span> · Last used{' '}
                    <span className="text-text-secondary" title={formatFullDate(apiKey.last_used_at)}>
                        {formatRelativeTime(apiKey.last_used_at)}
                    </span>
                    {expiry.status === 'expired' && (
                        <>
                            {' '}
                            · Expired <span className="text-text-secondary">{formatFullDate(apiKey.expires_at)}</span>
                        </>
                    )}
                    {(expiry.status === 'active' || expiry.status === 'expiring_soon') && (
                        <>
                            {' '}
                            · Expires <span className="text-text-secondary">{formatFullDate(apiKey.expires_at)}</span> ({expiry.timeLeft})
                        </>
                    )}
                </p>
            </div>

            <ExpiryAlert expiry={expiry} expiresAt={apiKey.expires_at} createKeyPath={canCreateKeys ? settingsPath(env, 'api-keys', 'new') : null} />

            <SettingsCard
                dirty={nameChanged || scopesChanged || allowedIps.changed}
                invalid={!!nameError || scopes.length === 0 || !!allowedIps.error}
                saving={isPending}
                canEdit={canEdit}
                onSave={onSave}
                onDiscard={() => {
                    setName(apiKey.display_name);
                    setScopes(savedScopes);
                    setAllowedIpRows(apiKey.allowed_ips);
                }}
            >
                <SettingsRow label="Name" htmlFor="key-name">
                    <Field data-invalid={!!nameError}>
                        <Input id="key-name" value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} aria-invalid={!!nameError} />
                        {nameError && <FieldError>{nameError}</FieldError>}
                    </Field>
                </SettingsRow>
                <SettingsRow label="Key ID" htmlFor="key-id">
                    <CopyInput id="key-id" mono value={apiKey.uuid} copyLabel="Copy key ID" />
                </SettingsRow>
                <SettingsRow label="API key" htmlFor="key-secret">
                    <SecretInput
                        id="key-secret"
                        value={apiKey.secret}
                        canReveal={canReadSecret}
                        disabledReason={PERMISSION_DENIED_REASON}
                        disabled={expiry.status === 'expired'}
                    />
                </SettingsRow>
                <AccessFields scopes={scopes} onChange={setScopes} readOnly={!canEdit} showEmptyError />
                <SettingsRow label="Allowed IP addresses" description="With no addresses, the key can be used from anywhere." htmlFor="key-allowed-ips">
                    <AllowedIpsInput id="key-allowed-ips" rows={allowedIpRows} onChange={setAllowedIpRows} allowedIps={allowedIps} disabled={!canEdit} />
                </SettingsRow>
            </SettingsCard>
        </div>
    );
};

const CreateKeyPage: React.FC<{ env: string; onBack: () => void; onCreated: (key: ApiKeyListItem) => void }> = ({ env, onBack, onCreated }) => {
    const [name, setName] = useState('');
    const [scopes, setScopes] = useState<string[]>([FULL_ACCESS]);
    const [allowedIpRows, setAllowedIpRows] = useState<string[]>([]);
    const allowedIps = useAllowedIps(allowedIpRows);
    const [expiryChoice, setExpiryChoice] = useState<ExpiryChoice>('never');
    const [expiryDate, setExpiryDate] = useState('');
    const [touched, setTouched] = useState(false);
    const { mutateAsync: createApiKey, isPending } = useCreateApiKey(env);
    const { toast } = useToast();

    const nameError = touched && !name.trim() ? 'Give the key a name.' : null;
    const expiry = getChosenExpiry(expiryChoice, expiryDate);
    const expiryError = touched ? expiry.error : null;

    const onCreate = async () => {
        setTouched(true);
        if (!name.trim() || scopes.length === 0 || allowedIps.error || expiry.error) return;
        try {
            const res = await createApiKey({
                display_name: name.trim(),
                scopes,
                ...(allowedIps.changed && { allowed_ips: allowedIps.entries }),
                ...(expiry.expiresAt && { expires_at: expiry.expiresAt })
            });
            onCreated(res.data);
        } catch (err) {
            toast({ title: apiErrorMessage(err, 'Failed to create API key'), variant: 'error' });
        }
    };

    return (
        <div className="flex max-w-205 flex-col gap-5">
            <KeyBreadcrumb current="New API key" onBack={onBack} />
            <SettingsCard
                footer={
                    <>
                        <span />
                        <div className="flex items-center gap-2">
                            <Button variant="ghost" size="sm" onClick={onBack}>
                                Cancel
                            </Button>
                            <Button variant="primary" size="sm" onClick={() => void onCreate()} loading={isPending}>
                                Create API key
                            </Button>
                        </div>
                    </>
                }
            >
                <SettingsRow label="Name" description="Name it after the service that uses it." htmlFor="key-name">
                    <Field data-invalid={!!nameError}>
                        <Input
                            id="key-name"
                            value={name}
                            placeholder="e.g. Production backend"
                            onChange={(e) => setName(e.target.value)}
                            aria-invalid={!!nameError}
                            autoFocus
                        />
                        {nameError && <FieldError>{nameError}</FieldError>}
                    </Field>
                </SettingsRow>
                <AccessFields scopes={scopes} onChange={setScopes} readOnly={false} showEmptyError={touched} />
                <SettingsRow label="Allowed IP addresses" description="With no addresses, the key can be used from anywhere." htmlFor="key-allowed-ips">
                    <AllowedIpsInput id="key-allowed-ips" rows={allowedIpRows} onChange={setAllowedIpRows} allowedIps={allowedIps} />
                </SettingsRow>
                <SettingsRow label="Expiration" description="The key stops working after this date. This can't be changed later." htmlFor="key-expiry">
                    <Field data-invalid={!!expiryError}>
                        <div className="flex flex-col gap-2">
                            <Select value={expiryChoice} onValueChange={(value) => setExpiryChoice(value as ExpiryChoice)}>
                                <SelectTrigger id="key-expiry" aria-label="Expiration" className="h-8 w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {EXPIRY_CHOICES.map(({ value, label }) => (
                                        <SelectItem key={value} value={value}>
                                            {label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {expiryChoice === 'custom' && (
                                <Input
                                    type="date"
                                    value={expiryDate}
                                    onChange={(e) => setExpiryDate(e.target.value)}
                                    aria-label="Expiration date"
                                    aria-invalid={!!expiryError}
                                />
                            )}
                        </div>
                        {expiryError && <FieldError>{expiryError}</FieldError>}
                    </Field>
                </SettingsRow>
            </SettingsCard>
        </div>
    );
};

const CreatedKeyPage: React.FC<{ apiKey: ApiKeyListItem; env: string; onDone: () => void }> = ({ apiKey, env, onDone }) => {
    const { toast } = useToast();
    const envLine = `${secretKeyEnvVar(env)}=${apiKey.secret}`;

    return (
        <div className="flex max-w-205 flex-col gap-5">
            <KeyBreadcrumb current={apiKey.display_name} onBack={onDone} />
            <SettingsCard
                footer={
                    <>
                        <span className="type-text-regular-xs text-text-muted">You can reveal it again later.</span>
                        <Button variant="primary" size="sm" onClick={onDone}>
                            Done
                        </Button>
                    </>
                }
            >
                <Alert variant="success">
                    <CircleCheck />
                    <AlertDescription>API key created. Copy it into your backend.</AlertDescription>
                </Alert>
                <div className="flex flex-col gap-1.5">
                    <label htmlFor="key-env-line" className="type-text-medium-sm text-text-default">
                        Add to your <InlineCode>.env</InlineCode>
                    </label>
                    <CopyInput id="key-env-line" mono value={envLine} copyLabel="Copy .env line" />
                    <div>
                        <LinkButton
                            size="sm"
                            leftIcon={<Copy />}
                            onClick={() => {
                                void copyText(apiKey.secret).then(
                                    () => toast({ title: 'API key copied', variant: 'success' }),
                                    () => toast({ title: 'Couldn’t copy. Select the value and copy it manually.', variant: 'error' })
                                );
                            }}
                        >
                            Copy key only
                        </LinkButton>
                    </div>
                </div>
            </SettingsCard>
        </div>
    );
};

const ManagedSecretKeyView: React.FC<{ secretKey: string; env: string; canReadSecret: boolean }> = ({ secretKey, env, canReadSecret }) => (
    <SettingsCard title="API key">
        <p className="type-text-regular-sm text-text-secondary">
            This key is managed through the <InlineCode>{secretKeyEnvVar(env)}</InlineCode> environment variable.
        </p>
        <SecretInput value={secretKey} canReveal={canReadSecret} disabledReason={PERMISSION_DENIED_REASON} aria-label="API key" />
    </SettingsCard>
);

export const ApiKeys: React.FC<{ subPath?: string }> = ({ subPath }) => {
    const env = useStore((state) => state.env);
    const navigate = useNavigate();
    const { data, isLoading } = useApiKeys(env);
    const ipAllowlistAvailability = useApiKeyIpAllowlistAvailability();
    const { data: envData } = useEnvironment(env);
    const [createdKey, setCreatedKey] = useState<ApiKeyListItem | null>(null);

    useEffect(() => {
        // 'new' is still on screen for a render after the key is created, before the URL switches to its id.
        if (createdKey && subPath !== 'new' && subPath !== String(createdKey.id)) {
            setCreatedKey(null);
        }
    }, [subPath, createdKey]);

    const { can } = usePermissions();
    const canReadSecret = can('environment:settings:read_secret');
    const canManageKeys = can('environment:api_keys:update');
    const canCreateKeys = can('environment:api_keys:create');
    const canDeleteKeys = can('environment:api_keys:delete');
    const managedSecretKey = envData?.environmentAndAccount?.managed_secret_key ?? null;

    const apiKeys = data?.data ?? [];
    const listPath = settingsPath(env, 'api-keys');
    const backToList = () => {
        setCreatedKey(null);
        void navigate(listPath);
    };

    if (managedSecretKey) {
        return <ManagedSecretKeyView secretKey={managedSecretKey} env={env} canReadSecret={canReadSecret} />;
    }

    if (subPath === 'new') {
        if (!canCreateKeys) {
            return <Navigate replace to={listPath} />;
        }
        return (
            <CreateKeyPage
                env={env}
                onBack={backToList}
                onCreated={(key) => {
                    setCreatedKey(key);
                    void navigate(settingsPath(env, 'api-keys', key.id), { replace: true });
                }}
            />
        );
    }

    if (subPath) {
        if (createdKey && String(createdKey.id) === subPath) {
            return <CreatedKeyPage apiKey={createdKey} env={env} onDone={backToList} />;
        }
        if (isLoading) {
            return <SettingsCardSkeleton rows={['input', 'input', 'input', 'input']} />;
        }
        const apiKey = apiKeys.find((k) => String(k.id) === subPath);
        if (!apiKey) {
            return <Navigate replace to={listPath} />;
        }
        return (
            <KeyPage
                key={apiKey.id}
                apiKey={apiKey}
                env={env}
                onBack={backToList}
                canReadSecret={canReadSecret}
                canManageKeys={canManageKeys}
                canCreateKeys={canCreateKeys}
                canDeleteKeys={canDeleteKeys}
            />
        );
    }

    if (isLoading) {
        return <Skeleton className="h-[200px] w-full" />;
    }

    const createButton = canCreateKeys && (
        <Button variant="primary" onClick={() => void navigate(settingsPath(env, 'api-keys', 'new'))}>
            <Plus />
            Create API key
        </Button>
    );

    if (apiKeys.length === 0) {
        return (
            <div className="flex min-h-79 flex-col items-center justify-center gap-5 rounded-ds-xs border-ds-1 border-border-muted bg-surface-panel-muted px-10 pt-6 pb-10 text-center">
                <span className="flex size-10 items-center justify-center rounded-ds-sm border-ds-1 border-border-default bg-surface-panel text-icon-default">
                    <KeyRound className="size-5" />
                </span>
                <div className="flex flex-col items-center gap-1.5">
                    <span className="type-heading-sm text-text-strong">No API keys in {env}</span>
                    <span className="max-w-[422px] type-text-regular-md text-text-secondary">
                        Your backend needs an API key to call the Nango API. Create one and scope it to what it needs.
                    </span>
                </div>
                {createButton}
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-5">
            {createButton && <div className="flex justify-end">{createButton}</div>}
            <div className="rounded bg-surface-panel">
                <Table>
                    <TableHeader>
                        <TableRow className="h-7">
                            <ListHead>Name</ListHead>
                            <ListHead>API key</ListHead>
                            <ListHead>Access</ListHead>
                            <ListHead>Allowed from</ListHead>
                            <ListHead>Created</ListHead>
                            <ListHead>Last used</ListHead>
                            <ListHead>
                                <span className="sr-only">Open</span>
                            </ListHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {apiKeys.map((key) => {
                            return (
                                <TableRow key={key.id} href={settingsPath(env, 'api-keys', key.id)} className="group">
                                    <ListCell rowLinkLabel={key.display_name}>
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="type-text-regular-xs text-text-default">{key.display_name}</span>
                                            <ExpiryBadge expiry={getApiKeyExpiry(key.expires_at)} />
                                        </span>
                                    </ListCell>
                                    <ListCell>
                                        <span className="inline-flex items-center gap-1 type-code-regular-xs text-text-secondary">
                                            …{key.secret.slice(-4)}
                                            {canReadSecret && (
                                                <span className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                                                    <CopyButton value={key.secret} aria-label={`Copy API key for ${key.display_name}`} />
                                                </span>
                                            )}
                                        </span>
                                    </ListCell>
                                    <ListCell>
                                        <span className="type-text-regular-xs text-text-secondary">{accessLabel(renameLegacyScopes(key.scopes))}</span>
                                    </ListCell>
                                    <ListCell title={allowedIpsLabel(key.allowed_ips, ipAllowlistAvailability).title}>
                                        <span className="type-text-regular-xs text-text-secondary">
                                            {allowedIpsLabel(key.allowed_ips, ipAllowlistAvailability).label}
                                        </span>
                                    </ListCell>
                                    <ListCell title={formatFullDate(key.created_at)}>
                                        <span className="type-code-regular-xs text-text-secondary">{formatShortDate(key.created_at)}</span>
                                    </ListCell>
                                    <ListCell title={formatFullDate(key.last_used_at)}>
                                        <span className="type-text-regular-xs text-text-secondary">{formatRelativeTime(key.last_used_at)}</span>
                                    </ListCell>
                                    <TableCell className="w-8 px-3">
                                        <ArrowRight className="pointer-events-none size-3.5 text-icon-default opacity-0 group-focus-within:opacity-100 group-hover:opacity-100" />
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
};
