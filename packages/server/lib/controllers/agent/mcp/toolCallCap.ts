import { capping } from '../../../utils/usage.js';
import { PublicMcpError } from '../../mcp/utils.js';

import type { DBPlan } from '@nangohq/types';

/**
 * For the tools the server answers itself. The ones that run a function are capped in jobs, so
 * checking them here too would only duplicate that.
 */
export async function isCapped(plan: DBPlan | null): Promise<boolean> {
    const status = await capping.getStatus(plan, 'tool_calls');
    return status.isCapped;
}

export function makeCappedError({ integrationId }: { integrationId?: string } = {}): PublicMcpError {
    return new PublicMcpError(
        'The account has reached the tool call limit of its plan, and trying again will not change that. Tell the user the request cannot be completed.',
        { code: 'plan_limit', ...(integrationId ? { integrationId } : {}) }
    );
}
