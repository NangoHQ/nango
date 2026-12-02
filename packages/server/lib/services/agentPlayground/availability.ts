import { getFlags } from '@nangohq/feature-flags';
import { isCloud, isDocker } from '@nangohq/utils';

import { envs } from '../../env.js';

import type { AgentPlaygroundAvailability } from '@nangohq/types';

export async function getAgentPlaygroundAvailability(accountUuid: string): Promise<AgentPlaygroundAvailability> {
    const flagOn = await getFlags().isAgentPlaygroundEnabled(accountUuid);
    if (!flagOn) {
        return isCloud ? 'not_available' : 'not_set_up';
    }
    // Outside Docker, a missing key falls back to the mock model, so local dev still works.
    if (!envs.OPENAI_API_KEY && isDocker) {
        return 'not_set_up';
    }
    return 'enabled';
}
