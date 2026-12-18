import { afterEach, describe, expect, it, vi } from 'vitest';

import { flags } from '@nangohq/utils';

import { canExportOtel, isClearingOtlpSettings } from './otel.js';
import { hasRbac } from './rbac.js';

import type * as NangoUtils from '@nangohq/utils';

const planFlag = vi.hoisted(() => ({ enabled: true }));
vi.mock('@nangohq/utils', async () => {
    const actual: typeof NangoUtils = await vi.importActual('@nangohq/utils');
    return {
        ...actual,
        get flagHasPlan() {
            return planFlag.enabled;
        }
    };
});

describe('paid features without a plan', () => {
    afterEach(() => {
        planFlag.enabled = true;
        flags.hasPaidFeaturesWithoutPlan = true;
    });

    it('reads OTel export from the plan', () => {
        expect(canExportOtel({ has_otel: true })).toBe(true);
        expect(canExportOtel({ has_otel: false })).toBe(false);
    });

    it('allows OTel export and RBAC without a plan outside free self-hosted', async () => {
        planFlag.enabled = false;

        expect(canExportOtel(null)).toBe(true);
        expect((await hasRbac({ accountId: 1 })).unwrap()).toBe(true);
    });

    it('blocks OTel export and RBAC on free self-hosted', async () => {
        planFlag.enabled = false;
        flags.hasPaidFeaturesWithoutPlan = false;

        expect(canExportOtel(null)).toBe(false);
        expect((await hasRbac({ accountId: 1 })).unwrap()).toBe(false);
    });
});

describe('isClearingOtlpSettings', () => {
    it('is true only for an empty endpoint with no headers', () => {
        expect(isClearingOtlpSettings({ endpoint: '', headers: undefined })).toBe(true);
        expect(isClearingOtlpSettings({ endpoint: '', headers: [] })).toBe(true);
        expect(isClearingOtlpSettings({ endpoint: '', headers: [{ name: 'a', value: 'b' }] })).toBe(false);
        expect(isClearingOtlpSettings({ endpoint: 'https://otel.example.com', headers: [] })).toBe(false);
        expect(isClearingOtlpSettings({ endpoint: undefined, headers: [] })).toBe(false);
    });
});
