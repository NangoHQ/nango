// Relative, not `@/`: the root vitest config has no alias, and this module is reachable from a unit test.
import { formatKeyToLabel } from '../../utils/utils';

import type { FilterMenuOption } from '@/components/ui/FilterMenu';
import type { ApiAuditTrailEvent, AuditAction, AuditActionOf, AuditEventKey, AuditResource } from '@nangohq/types';

/**
 * Runtime twin of the audit event vocabulary, which `@nangohq/types` carries as types only. Kept in
 * step by the checks below, as `PUBLIC_ENVIRONMENT_SCOPES` does in `@nangohq/authz`.
 */
const actionsByResource = {
    connection: ['created', 'updated', 'metadata_updated', 'refreshed', 'deleted', 'credentials_read'],
    sync: ['enabled', 'disabled', 'paused', 'started', 'triggered', 'cancelled', 'frequency_changed', 'variant_created', 'variant_deleted'],
    function: ['deployed', 'upgraded', 'updated', 'deleted', 'variant_created', 'variant_deleted', 'variant_updated'],
    integration: ['created', 'updated', 'deleted', 'credentials_read'],
    api_key: ['created', 'updated', 'deleted', 'credentials_read'],
    member: ['invited', 'invite_accepted', 'invite_declined', 'invite_revoked', 'role_changed', 'removed'],
    team: ['updated'],
    user: ['updated'],
    environment: ['created', 'updated', 'variables_changed', 'webhook_urls_changed', 'webhook_signing_key_rotated', 'deleted', 'credentials_read'],
    app_auth: ['login', 'logout', 'signup', 'password_changed', 'password_reset'],
    mfa: ['enrolled', 'enabled', 'disabled', 'verified', 'recovery_regenerated'],
    billing: [
        'plan_changed',
        'trial_extended',
        'details_changed',
        'payment_method_added',
        'payment_method_removed',
        'spend_alert_changed',
        'spend_alert_removed'
    ],
    audit_trail: ['exported', 'queried'],
    agent_session: ['created', 'terminated']
} as const satisfies { [R in AuditResource]: readonly AuditActionOf<R>[] };

type ListedEvent = { [R in AuditResource]: `${R}.${(typeof actionsByResource)[R][number]}` }[AuditResource];
true satisfies [Exclude<AuditEventKey, ListedEvent>] extends [never] ? true : never;

const resourceLabels: Record<AuditResource, string> = {
    connection: 'Connection',
    sync: 'Sync',
    function: 'Function',
    integration: 'Integration',
    api_key: 'API key',
    member: 'Member',
    team: 'Team',
    user: 'User',
    environment: 'Environment',
    app_auth: 'Authentication',
    mfa: 'MFA',
    billing: 'Billing',
    audit_trail: 'Audit trail',
    agent_session: 'Agent session'
};

const allResources = Object.keys(actionsByResource) as AuditResource[];

const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);

export const resourceOptions: FilterMenuOption[] = allResources.map((resource) => ({ value: resource, label: resourceLabels[resource] })).sort(byLabel);

// `all` is accepted so links written before an empty filter meant "all" still load.
export const resourceValues: (AuditResource | 'all')[] = ['all', ...allResources];
export const actionValues: (AuditAction | 'all')[] = [
    'all',
    ...new Set(allResources.flatMap((resource) => actionsByResource[resource] as readonly AuditAction[]))
];

export function withoutAll<T extends string>(values: (T | 'all')[]): T[] {
    return values.filter((value): value is T => value !== 'all');
}

export function actionsForResources(resources: AuditResource[]): Set<AuditAction> {
    const scope = resources.length ? resources : allResources;
    return new Set(scope.flatMap((resource) => actionsByResource[resource] as readonly AuditAction[]));
}

export function actionOptionsForResources(resources: AuditResource[]): FilterMenuOption[] {
    return [...actionsForResources(resources)]
        .map((action) => ({
            value: action,
            label: formatKeyToLabel(action),
            ...(action === 'webhook_urls_changed' && {
                hint: 'Historical events only. New webhook URL and subscription changes appear under Environment · Updated. Select both actions to include older and newer changes.'
            })
        }))
        .sort(byLabel);
}

export function resourceLabel(resource: AuditResource): string {
    return resourceLabels[resource];
}

function selectionLabel<T>(values: T[], toLabel: (value: T) => string): string {
    return values.length ? values.map(toLabel).join(', ') : 'All';
}

export function resourceSelectionLabel(resources: AuditResource[]): string {
    return selectionLabel(resources, (resource) => resourceLabels[resource]);
}

export function actionSelectionLabel(actions: AuditAction[]): string {
    return selectionLabel(actions, formatKeyToLabel);
}

/** The API rejects `actions` without `resources`, so an action-only filter names the resources that declare it. */
export function resourcesOwningActions(actions: AuditAction[]): AuditResource[] {
    return allResources.filter((resource) => (actionsByResource[resource] as readonly AuditAction[]).some((action) => actions.includes(action)));
}

export function actorLabel(actor: ApiAuditTrailEvent['actor']): string {
    return actor.display ?? `${actor.type} ${actor.id}`;
}

export function viaLabel(via: ApiAuditTrailEvent['via']): string | undefined {
    return via?.map((entry) => `${entry.display ?? entry.id} (${entry.type}${entry.actorId ? `, actor ${entry.actorId}` : ''})`).join(', ');
}

export function eventLabel(event: Pick<ApiAuditTrailEvent, 'resource' | 'action'>): string {
    // Falls back to the raw key: a newer backend can send a resource this build has no label for.
    return `${resourceLabels[event.resource] ?? event.resource} · ${formatKeyToLabel(event.action)}`;
}

/** First target plus a count, so a deploy touching a dozen functions still occupies one row. */
export function targetsSummary(targets: ApiAuditTrailEvent['targets']): { first: string; rest: number } | null {
    const [first, ...rest] = targets.map((target) => target.display ?? target.id);
    return first ? { first, rest: rest.length } : null;
}

export function environmentLabel(event: Pick<ApiAuditTrailEvent, 'environment' | 'scope'>): string {
    if (event.environment) {
        return event.environment.display;
    }
    // An environment-scoped event can store a null environment, and `scope` is absent before NAN-6802.
    return event.scope === 'environment' ? '—' : 'Account-level';
}
