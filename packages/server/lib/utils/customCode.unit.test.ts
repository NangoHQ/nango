import { afterEach, describe, expect, it, vi } from 'vitest';

import { canUseCustomCode } from './customCode.js';

import type * as NangoUtils from '@nangohq/utils';

const flags = vi.hoisted(() => ({ flagHasPlan: true }));
vi.mock('@nangohq/utils', async () => {
    const actual: typeof NangoUtils = await vi.importActual('@nangohq/utils');
    return {
        ...actual,
        get flagHasPlan() {
            return flags.flagHasPlan;
        }
    };
});

describe('canUseCustomCode', () => {
    afterEach(() => {
        flags.flagHasPlan = true;
    });

    it('follows the plan flag', () => {
        expect(canUseCustomCode({ can_use_custom_code: true })).toBe(true);
        expect(canUseCustomCode({ can_use_custom_code: false })).toBe(false);
    });

    it('blocks a missing plan when the instance has plans', () => {
        expect(canUseCustomCode(null)).toBe(false);
    });

    it('allows everyone when the instance has no plans', () => {
        flags.flagHasPlan = false;
        expect(canUseCustomCode(null)).toBe(true);
        expect(canUseCustomCode({ can_use_custom_code: false })).toBe(true);
    });
});
