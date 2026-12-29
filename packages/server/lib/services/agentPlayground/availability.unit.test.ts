import { afterEach, describe, expect, it, vi } from 'vitest';

import { getFlags } from '@nangohq/feature-flags';

import { getAgentPlaygroundAvailability } from './availability.js';

import type * as Utils from '@nangohq/utils';

const runtime = vi.hoisted(() => ({
    envs: { OPENAI_API_KEY: 'sk-test' as string | undefined },
    isCloud: true,
    isDocker: true
}));

vi.mock('../../env.js', () => ({ envs: runtime.envs }));
vi.mock('@nangohq/utils', async (importOriginal) => {
    const original = await importOriginal<typeof Utils>();
    return {
        ...original,
        get isCloud() {
            return runtime.isCloud;
        },
        get isDocker() {
            return runtime.isDocker;
        }
    };
});

describe('getAgentPlaygroundAvailability', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        runtime.envs.OPENAI_API_KEY = 'sk-test';
        runtime.isCloud = true;
        runtime.isDocker = true;
    });

    it.each([
        { flag: true, isCloud: true, isDocker: true, key: 'sk-test', expected: 'enabled' },
        { flag: false, isCloud: true, isDocker: true, key: 'sk-test', expected: 'not_available' },
        { flag: false, isCloud: false, isDocker: true, key: 'sk-test', expected: 'not_set_up' },
        { flag: true, isCloud: false, isDocker: true, key: undefined, expected: 'not_set_up' },
        { flag: true, isCloud: true, isDocker: true, key: undefined, expected: 'not_available' },
        { flag: true, isCloud: false, isDocker: false, key: undefined, expected: 'enabled' }
    ])('flag $flag, cloud $isCloud, docker $isDocker, key $key is $expected', async ({ flag, isCloud, isDocker, key, expected }) => {
        vi.spyOn(getFlags(), 'isAgentPlaygroundEnabled').mockResolvedValue(flag);
        runtime.isCloud = isCloud;
        runtime.isDocker = isDocker;
        runtime.envs.OPENAI_API_KEY = key;

        expect(await getAgentPlaygroundAvailability('account-uuid')).toBe(expected);
    });
});
