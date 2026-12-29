import { pubsub } from '@nangohq/shared';

import type { DBEnvironment, DBTeam, UsageToolCallsEvent } from '@nangohq/types';

export function publishToolCallUsage({
    account,
    environment,
    toolName,
    integrationId = '',
    connectionId
}: {
    account: DBTeam;
    environment: DBEnvironment;
    toolName: UsageToolCallsEvent['payload']['properties']['toolName'];
    integrationId?: string | undefined;
    connectionId: string;
}): void {
    void pubsub.publisher.publish({
        subject: 'usage',
        type: 'usage.tool_calls',
        payload: {
            value: 1,
            properties: {
                accountId: account.id,
                environmentId: environment.id,
                environmentName: environment.name,
                integrationId,
                connectionId,
                toolName
            }
        }
    });
}
