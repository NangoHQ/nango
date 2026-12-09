import { useMeta } from '@/hooks/useMeta';
import { usePermissions } from '@/hooks/usePermissions';

import type { AgentPlaygroundAvailability } from '@nangohq/types';

// A server older than this webapp still sends a boolean. Drop the boolean once both are deployed.
export function agentPlaygroundAvailability(value: AgentPlaygroundAvailability | boolean | undefined): AgentPlaygroundAvailability {
    if (value === true || value === 'enabled') {
        return 'enabled';
    }
    if (value === 'not_set_up') {
        return 'not_set_up';
    }
    return 'not_available';
}

export function useCanUseAgentPlayground(): boolean {
    const { data: meta } = useMeta();
    const { can } = usePermissions();
    return agentPlaygroundAvailability(meta?.data.agentPlayground) === 'enabled' && can('environment:agent_sessions:write');
}
