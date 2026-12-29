// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { planHasRbac } from './usePlan';

import type { ApiPlan } from '@nangohq/types';

const env = vi.hoisted(() => ({ isHosted: false, features: { plan: true } }));
vi.mock('../utils/env', () => ({ globalEnv: env }));

describe('planHasRbac', () => {
    beforeEach(() => {
        env.isHosted = false;
        env.features.plan = true;
    });

    it('reads the plan when there is one', () => {
        expect(planHasRbac({ has_rbac: true } as ApiPlan)).toBe(true);
        expect(planHasRbac({ has_rbac: false } as ApiPlan)).toBe(false);
    });

    it('stays unlocked while the plan loads', () => {
        expect(planHasRbac(undefined)).toBe(true);
    });

    it('is unlocked without a plan layer outside free self-hosted', () => {
        env.features.plan = false;
        expect(planHasRbac(null)).toBe(true);
    });

    it('is locked on free self-hosted', () => {
        env.features.plan = false;
        env.isHosted = true;
        expect(planHasRbac(null)).toBe(false);
    });
});
