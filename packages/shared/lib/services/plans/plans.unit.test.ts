import { describe, expect, it } from 'vitest';

import { getPlanDefinition, plansList } from './definitions.js';
import { getGrowthAddonEnvironmentsMax, getGrowthAddonFlags, getGrowthAddonRateLimitSize, isOnNewPricing, mergeFlags } from './plans.js';

import type { DBPlan, PlanDefinition } from '@nangohq/types';

describe('mergeFlags', () => {
    it('restores growth feature flags to the plan defaults when the add-on is disabled', () => {
        const definition = getPlanDefinition('pay-as-you-go')!;

        expect(getGrowthAddonFlags(definition, true)).toMatchObject({
            has_otel: true,
            has_rbac: true,
            has_api_key_ip_allowlist: true,
            can_override_docs_connect_url: true,
            can_customize_connect_ui_theme: true,
            can_disable_connect_ui_watermark: true
        });
        expect(getGrowthAddonFlags(definition, false)).toMatchObject({
            has_otel: false,
            has_rbac: false,
            has_api_key_ip_allowlist: false,
            can_override_docs_connect_url: false,
            can_customize_connect_ui_theme: false,
            can_disable_connect_ui_watermark: false
        });
        expect(getGrowthAddonEnvironmentsMax(definition, true, 3)).toBe(10);
        expect(getGrowthAddonEnvironmentsMax(definition, true, 50)).toBe(50);
        expect(getGrowthAddonEnvironmentsMax(definition, false, 10)).toBe(3);
        expect(getGrowthAddonRateLimitSize(definition, true, 'l')).toBe('xl');
        expect(getGrowthAddonRateLimitSize(definition, true, '2xl')).toBe('2xl');
        expect(getGrowthAddonRateLimitSize(definition, false, 'xl')).toBe('l');
    });

    it('should cap only connections on the free plan', () => {
        expect(getPlanDefinition('free')?.flags).toMatchObject({
            connections_max: 10,
            function_duration_seconds_max: null,
            records_max: null,
            proxy_max: null,
            function_executions_max: null,
            function_compute_gbms_max: null,
            webhook_forwards_max: null,
            function_logs_max: null,
            data_transfer_max: null,
            tool_calls_max: null,
            sync_duration_seconds_max: null,
            sync_data_transfer_max: null
        });
    });

    it('should enable RBAC by default on free-uncapped, startup-deal, growth, growth-v2 and enterprise plans', () => {
        expect(getPlanDefinition('free')?.flags.has_rbac).toBe(false);
        expect(getPlanDefinition('starter')?.flags.has_rbac).toBe(false);
        expect(getPlanDefinition('starter-v2')?.flags.has_rbac).toBe(false);
        expect(getPlanDefinition('pay-as-you-go')?.flags.has_rbac).toBe(false);
        expect(getPlanDefinition('starter-legacy')?.flags.has_rbac).toBe(false);
        expect(getPlanDefinition('scale-legacy')?.flags.has_rbac).toBe(false);
        expect(getPlanDefinition('growth-legacy')?.flags.has_rbac).toBe(false);
        expect(getPlanDefinition('growth')?.flags.has_rbac).toBe(true);
        expect(getPlanDefinition('growth-v2')?.flags.has_rbac).toBe(true);
        expect(getPlanDefinition('enterprise')?.flags.has_rbac).toBe(true);
        expect(getPlanDefinition('enterprise-cloud-hosted')?.flags.has_rbac).toBe(true);
        expect(getPlanDefinition('free-uncapped')?.flags.has_rbac).toBe(true);
        expect(getPlanDefinition('startup-deal')?.flags.has_rbac).toBe(true);
    });

    it('should allow API key IP allowlists on the plans that have RBAC', () => {
        for (const plan of plansList) {
            expect(plan.flags.has_api_key_ip_allowlist, plan.code).toBe(plan.flags.has_rbac);
        }
    });

    it('should enable control-plane audit trail ingestion by default on every plan but free', () => {
        expect(getPlanDefinition('free')?.flags.has_audit_trail_control_plane).toBe(false);
        for (const plan of plansList.filter((p) => p.code !== 'free')) {
            expect(plan.flags.has_audit_trail_control_plane, plan.code).toBe(true);
        }
    });

    it('should record credential reads on the data plane by default on every plan but free', () => {
        expect(getPlanDefinition('free')?.flags.audit_trail_data_plane_scopes).toEqual([]);
        for (const plan of plansList.filter((p) => p.code !== 'free')) {
            expect(plan.flags.audit_trail_data_plane_scopes, plan.code).toEqual(['read_credentials']);
        }
    });

    it('should allow custom code by default on every plan but free', () => {
        expect(getPlanDefinition('free')?.flags.can_use_custom_code).toBe(false);
        for (const plan of plansList.filter((p) => p.code !== 'free')) {
            expect(plan.flags.can_use_custom_code, plan.code).toBe(true);
        }
    });

    it('should grant custom code when a free account without it starts paying', () => {
        const currentPlan = makePlan({ code: 'free', flagOverrides: { can_use_custom_code: false } });
        const newFlags = mergeFlags({ currentPlan, newPlanDefinition: getPlanDefinition('pay-as-you-go')! });
        expect(newFlags.can_use_custom_code).toBe(true);
    });

    it('should not grant custom code on a downgrade to free when it was turned off by hand', () => {
        const currentPlan = makePlan({ code: 'pay-as-you-go', flagOverrides: { can_use_custom_code: false } });
        const newFlags = mergeFlags({ currentPlan, newPlanDefinition: getPlanDefinition('free')! });
        expect(newFlags.can_use_custom_code).toBe(false);
    });

    it('should lift the tool call and sync caps when a free account starts paying', () => {
        const currentPlan = makePlan({
            code: 'free',
            flagOverrides: { tool_calls_max: 10_000, sync_duration_seconds_max: 36_000, sync_data_transfer_max: 10_000_000_000 }
        });
        const newFlags = mergeFlags({ currentPlan, newPlanDefinition: getPlanDefinition('pay-as-you-go')! });
        expect(newFlags).toMatchObject({ tool_calls_max: null, sync_duration_seconds_max: null, sync_data_transfer_max: null });
    });

    it('should show the overdue invoices banner on every plan but enterprise', () => {
        const enterprisePlans: PlanDefinition['code'][] = ['enterprise', 'enterprise-cloud-hosted'];
        for (const plan of plansList) {
            expect(plan.flags.has_overdue_invoices_banner, plan.code).toBe(!enterprisePlans.includes(plan.code));
        }
    });

    it.each([
        { from: 'growth-v2', to: 'enterprise', override: undefined, expected: false },
        { from: 'pay-as-you-go', to: 'enterprise-cloud-hosted', override: undefined, expected: false },
        { from: 'enterprise', to: 'growth-v2', override: undefined, expected: true },
        { from: 'enterprise-cloud-hosted', to: 'pay-as-you-go', override: undefined, expected: true },
        { from: 'pay-as-you-go', to: 'growth-v2', override: false, expected: false }
    ] as { from: PlanDefinition['code']; to: PlanDefinition['code']; override: boolean | undefined; expected: boolean }[])(
        'should set the overdue invoices banner to $expected when moving from $from to $to with override $override',
        ({ from, to, override, expected }) => {
            const currentPlan = makePlan({ code: from, flagOverrides: override === undefined ? {} : { has_overdue_invoices_banner: override } });
            const newFlags = mergeFlags({ currentPlan, newPlanDefinition: getPlanDefinition(to)! });
            expect(newFlags.has_overdue_invoices_banner).toBe(expected);
        }
    );

    it('should not grant the audit trail UI on any plan, since it is enabled per account by hand', () => {
        for (const plan of plansList) {
            expect(plan.flags.has_audit_trail_access, plan.code).toBeUndefined();
        }
    });

    describe.each([
        { from: 'starter-v2', to: 'free' },
        { from: 'pay-as-you-go', to: 'free' },
        { from: 'growth-v2', to: 'starter-v2' },
        { from: 'enterprise-cloud-hosted', to: 'free' },
        { from: 'enterprise-cloud-hosted', to: 'starter-v2' },
        { from: 'enterprise-cloud-hosted', to: 'growth-v2' },
        { from: 'enterprise-cloud-hosted', to: 'enterprise' },
        { from: 'enterprise-cloud-hosted', to: 'free-uncapped' },
        { from: 'enterprise-cloud-hosted', to: 'startup-deal' },
        { from: 'free-uncapped', to: 'free' },
        { from: 'free-uncapped', to: 'starter-v2' },
        { from: 'free-uncapped', to: 'growth-v2' },
        { from: 'free-uncapped', to: 'enterprise' },
        { from: 'free-uncapped', to: 'enterprise-cloud-hosted' },
        { from: 'free-uncapped', to: 'startup-deal' },
        { from: 'startup-deal', to: 'free' },
        { from: 'startup-deal', to: 'free-uncapped' },
        { from: 'startup-deal', to: 'starter-v2' }
    ] as { from: PlanDefinition['code']; to: PlanDefinition['code'] }[])('when downgrading from $from to $to', ({ from, to }) => {
        it('should reset all flags to new plan default values, including overrides', () => {
            const currentPlan = makePlan({
                code: from,
                flagOverrides: {
                    environments_max: 99,
                    api_rate_limit_size: 'xl',
                    has_otel: true,
                    proxy_max: 99_999_999,
                    has_audit_trail_control_plane: true,
                    has_audit_trail_access: true
                }
            });
            const newPlanDefinition = getPlanDefinition(to)!;
            const newFlags = mergeFlags({
                currentPlan,
                newPlanDefinition
            });

            expect(newFlags).toMatchObject({ ...newPlanDefinition.flags, can_use_custom_code: true });
            // No plan grants the audit trail UI, so it is absent from the merge and the column keeps
            // whatever was set by hand — unlike every other flag, a downgrade does not revoke it.
            expect(newFlags).not.toHaveProperty('has_audit_trail_access');
        });
    });

    describe.each([
        { from: 'free', to: 'starter-v2' }, // upgrade from free
        { from: 'starter-v2', to: 'growth-v2' }, // upgrade from paid
        { from: 'starter', to: 'starter-v2' }, // migration
        { from: 'starter-legacy', to: 'starter-v2' }, // migration
        { from: 'starter', to: 'growth-v2' }, // upgrade and migration
        { from: 'starter-legacy', to: 'growth-v2' } // upgrade and migration
        // NOTE: pay-as-you-go is deliberately absent: its add-on-gated flags are recomputed rather than
        // merged, so the "keep more generous overrides" rule does not hold for them. Covered below.
    ] as { from: PlanDefinition['code']; to: PlanDefinition['code'] }[])('when upgrading/migrating from $from to $to', ({ from, to }) => {
        it('should apply new plan defaults if no overrides', () => {
            const currentPlan = makePlan({ code: from, flagOverrides: {} });
            const newPlanDefinition = getPlanDefinition(to)!;
            const newFlags = mergeFlags({
                currentPlan,
                newPlanDefinition
            });
            expect(newFlags).toMatchObject(newPlanDefinition.flags);
        });
        it('should apply new plan defaults and keep more generous overrides', () => {
            const currentPlan = makePlan({
                code: from,
                flagOverrides: {
                    environments_max: 50,
                    has_otel: true,
                    api_rate_limit_size: '2xl',
                    proxy_max: 99_999_999,
                    can_disable_connect_ui_watermark: false,
                    has_audit_trail_control_plane: false,
                    has_audit_trail_access: true
                }
            });
            const newPlanDefinition = getPlanDefinition(to)!;
            const newFlags = mergeFlags({
                currentPlan,
                newPlanDefinition
            });

            expect(newFlags).toMatchObject({
                ...newPlanDefinition.flags,
                environments_max: 50, // Keep override
                has_otel: true, // Keep override
                api_rate_limit_size: '2xl', // Keep override
                has_audit_trail_control_plane: true // New plan grants it, so a paid plan always ends up recording
                // proxy_max: new plan more generous default (null)
                // can_disable_connect_ui_watermark: new plan more generous default (true)
            });
            expect(newFlags).not.toHaveProperty('has_audit_trail_access');
        });
    });

    it('should keep data-plane scopes set by hand on an upgrade, without repeating the ones the plan grants', () => {
        const currentPlan = makePlan({ code: 'free', flagOverrides: { audit_trail_data_plane_scopes: ['read_credentials'] } });
        const newFlags = mergeFlags({ currentPlan, newPlanDefinition: getPlanDefinition('starter-v2')! });
        expect(newFlags.audit_trail_data_plane_scopes).toEqual(['read_credentials']);
    });

    it('should drop data-plane scopes on a downgrade to free', () => {
        const currentPlan = makePlan({ code: 'starter-v2', flagOverrides: { audit_trail_data_plane_scopes: ['read_credentials'] } });
        const newFlags = mergeFlags({ currentPlan, newPlanDefinition: getPlanDefinition('free')! });
        expect(newFlags.audit_trail_data_plane_scopes).toEqual([]);
    });

    describe.each([{ from: 'free' }, { from: 'starter-v2' }, { from: 'growth-v2' }] as { from: PlanDefinition['code'] }[])(
        'when moving from $from to pay-as-you-go',
        ({ from }) => {
            const payAsYouGo = getPlanDefinition('pay-as-you-go')!;

            it('should apply the plan defaults for the gated flags when no add-on is active', () => {
                const newFlags = mergeFlags({
                    currentPlan: makePlan({ code: from, flagOverrides: {} }),
                    newPlanDefinition: payAsYouGo
                });
                expect(newFlags).toMatchObject({
                    has_otel: false,
                    has_rbac: false,
                    has_api_key_ip_allowlist: false,
                    can_override_docs_connect_url: false,
                    can_customize_connect_ui_theme: false,
                    can_disable_connect_ui_watermark: false
                });
            });

            it('should reset add-on limits to the plan defaults when no add-on is active, override or not', () => {
                const currentPlan = makePlan({ code: from, flagOverrides: { environments_max: 50, api_rate_limit_size: '2xl' } });
                const newFlags = mergeFlags({ currentPlan, newPlanDefinition: payAsYouGo });
                expect(newFlags).toMatchObject({
                    environments_max: payAsYouGo.flags.environments_max,
                    api_rate_limit_size: payAsYouGo.flags.api_rate_limit_size
                });
            });

            it('should revoke add-on-gated flags when no add-on is active, override or not', () => {
                const currentPlan = makePlan({ code: from, flagOverrides: { has_otel: true, has_rbac: true, can_customize_connect_ui_theme: true } });
                const newFlags = mergeFlags({ currentPlan, newPlanDefinition: payAsYouGo });

                expect(newFlags).toMatchObject({ has_otel: false, has_rbac: false, can_customize_connect_ui_theme: false });
            });

            it('should grant the growth feature set when the add-on is active', () => {
                const newFlags = mergeFlags({
                    currentPlan: makePlan({ code: from, flagOverrides: {}, hasGrowthFeatures: true }),
                    newPlanDefinition: payAsYouGo
                });

                expect(newFlags).toMatchObject({
                    has_otel: true,
                    has_rbac: true,
                    has_api_key_ip_allowlist: true,
                    can_customize_connect_ui_theme: true,
                    can_override_docs_connect_url: true,
                    can_disable_connect_ui_watermark: true,
                    environments_max: 10,
                    api_rate_limit_size: 'xl'
                });
            });

            it('should keep higher limits than the add-on grants', () => {
                const newFlags = mergeFlags({
                    currentPlan: makePlan({ code: from, flagOverrides: { environments_max: 50, api_rate_limit_size: '2xl' }, hasGrowthFeatures: true }),
                    newPlanDefinition: payAsYouGo
                });

                expect(newFlags).toMatchObject({ environments_max: 50, api_rate_limit_size: '2xl' });
            });
        }
    );

    it('should leave every other plan untouched by the add-on pass', () => {
        // Enterprise grants the same features directly, so it must not be affected by add-on state
        const enterprise = getPlanDefinition('enterprise')!;
        const currentPlan = makePlan({ code: 'growth-v2', flagOverrides: { has_rbac: true, has_otel: true } });

        expect(mergeFlags({ currentPlan, newPlanDefinition: enterprise })).toEqual(
            mergeFlags({ currentPlan: { ...currentPlan, has_growth_features: true }, newPlanDefinition: enterprise })
        );
    });
});

describe('isOnNewPricing', () => {
    it('starts at Pay-as-you-go v3 and Free v7 outside production', () => {
        expect(isOnNewPricing({ name: 'pay-as-you-go', orb_plan_version: 3 }, 'development')).toBe(true);
        expect(isOnNewPricing({ name: 'pay-as-you-go', orb_plan_version: 2 }, 'development')).toBe(false);
        expect(isOnNewPricing({ name: 'free', orb_plan_version: 7 }, 'staging')).toBe(true);
        expect(isOnNewPricing({ name: 'free', orb_plan_version: 6 }, 'staging')).toBe(false);
    });

    it('keeps an account whose version is unknown on the old pricing', () => {
        expect(isOnNewPricing({ name: 'pay-as-you-go', orb_plan_version: null }, 'development')).toBe(false);
    });

    it('starts at Pay-as-you-go v2 and Free v5 in production', () => {
        expect(isOnNewPricing({ name: 'pay-as-you-go', orb_plan_version: 2 }, 'production')).toBe(true);
        expect(isOnNewPricing({ name: 'pay-as-you-go', orb_plan_version: 1 }, 'production')).toBe(false);
        expect(isOnNewPricing({ name: 'free', orb_plan_version: 5 }, 'production')).toBe(true);
        expect(isOnNewPricing({ name: 'free', orb_plan_version: 4 }, 'production')).toBe(false);
    });
});

describe('self-serve transitions', () => {
    const starter = getPlanDefinition('starter-v2')!;
    const growth = getPlanDefinition('growth-v2')!;

    it('should not offer a move between the sunset starter-v2 and growth-v2 plans', () => {
        expect(starter.nextPlan).not.toContain('growth-v2');
        expect(starter.prevPlan).not.toContain('growth-v2');
        expect(growth.nextPlan).not.toContain('starter-v2');
        expect(growth.prevPlan).not.toContain('starter-v2');
    });

    it('should keep the moves off a sunset plan that stay open', () => {
        expect(starter.prevPlan).toContain('free');
        expect(starter.nextPlan).toContain('enterprise');
        expect(growth.prevPlan).toContain('free');
        expect(growth.nextPlan).toContain('enterprise');
    });

    it.each(['starter-v2', 'growth-v2', 'starter', 'growth', 'starter-legacy', 'scale-legacy', 'growth-legacy'] as DBPlan['name'][])(
        'should mark %s retired',
        (code) => {
            expect(getPlanDefinition(code)?.retired).toBe(true);
        }
    );

    it.each(['free', 'free-uncapped', 'pay-as-you-go', 'startup-deal', 'enterprise', 'enterprise-cloud-hosted'] as DBPlan['name'][])(
        'should leave %s on sale',
        (code) => {
            expect(getPlanDefinition(code)?.retired ?? false).toBe(false);
        }
    );

    it('should keep pay-as-you-go out of the legacy card set', () => {
        expect(getPlanDefinition('pay-as-you-go')?.hidden).toBe(true);
    });

    it('should not offer retired plans to new accounts', () => {
        expect(getPlanDefinition('free')?.nextPlan).not.toContain('starter-v2');
        expect(getPlanDefinition('free')?.nextPlan).not.toContain('growth-v2');
        expect(getPlanDefinition('free')?.nextPlan).toContain('pay-as-you-go');
        expect(starter.retired).toBe(true);
        expect(growth.retired).toBe(true);
    });
});

function makePlan({
    code,
    flagOverrides,
    hasGrowthFeatures = false
}: {
    code: DBPlan['name'];
    flagOverrides: PlanDefinition['flags'];
    hasGrowthFeatures?: boolean;
}): DBPlan {
    const defaultPlanDefinition = getPlanDefinition(code)!;
    return {
        id: 1,
        account_id: 1,
        name: code,
        has_growth_features: hasGrowthFeatures,
        growth_features_starts_at: null,
        growth_features_ends_at: null,
        created_at: new Date(),
        updated_at: new Date(),
        stripe_customer_id: null,
        stripe_payment_id: null,
        orb_customer_id: null,
        orb_subscription_id: null,
        orb_future_plan: null,
        orb_future_plan_at: null,
        orb_subscribed_at: null,
        orb_plan_version: null,
        api_rate_limit_size: 'm',
        monthly_actions_max: null,
        monthly_active_records_max: null,
        sync_frequency_secs_min: 3600,
        has_otel: false,
        has_webhooks_forward: false,
        has_webhooks_script: false,
        has_rbac: false,
        has_api_key_ip_allowlist: false,
        has_audit_trail_control_plane: false,
        has_audit_trail_access: false,
        audit_trail_data_plane_scopes: [],
        can_customize_connect_ui_theme: false,
        can_override_docs_connect_url: false,
        can_disable_connect_ui_watermark: false,
        can_use_custom_code: false,
        has_overdue_invoices_banner: true,
        environments_max: 2,
        connections_max: null,
        records_max: null,
        proxy_max: null,
        function_executions_max: null,
        function_compute_gbms_max: null,
        function_duration_seconds_max: null,
        webhook_forwards_max: null,
        function_logs_max: null,
        data_transfer_max: null,
        tool_calls_max: null,
        sync_duration_seconds_max: null,
        sync_data_transfer_max: null,
        sync_function_runtime: 'runner',
        sync_lambda_checkpoint_required: true,
        action_function_runtime: 'runner',
        webhook_function_runtime: 'runner',
        on_event_function_runtime: 'runner',
        function_runtime: 'lambda',
        has_records_autopruning: true,
        variants_per_sync_max: 100,
        fleet_node_routing_override: null,
        records_store: 'default',
        lambda_tenant_isolation: defaultPlanDefinition.flags.lambda_tenant_isolation ?? false,
        export_runner_telemetry: defaultPlanDefinition.flags.export_runner_telemetry ?? false,
        ...defaultPlanDefinition.flags,
        ...flagOverrides
    };
}
