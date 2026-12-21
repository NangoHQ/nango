import get from 'lodash-es/get.js';

import { connectionService } from '@nangohq/shared';

import { dispatchWebhookExecutions } from './dispatch.js';
import { countUnverifiedWebhook } from './missing-secret.js';

import type { DispatchContext } from './dispatch.js';
import type { UnverifiedOutcome, UnverifiedWebhook } from './missing-secret.js';
import type { LogContextGetter } from '@nangohq/logs';
import type { ConnectionInternal, DBConnectionDecrypted, DBEnvironment, DBIntegrationDecrypted, DBPlan, DBTeam, HttpRequest, Metadata } from '@nangohq/types';

export class InternalNango {
    readonly team: DBTeam;
    readonly environment: DBEnvironment;
    readonly plan?: DBPlan | undefined;
    readonly integration: DBIntegrationDecrypted;
    readonly request: HttpRequest;
    readonly logContextGetter: LogContextGetter;

    /** Set by a routing script when it let an unverified webhook through. */
    unverified?: UnverifiedWebhook | undefined;

    constructor(opts: {
        team: DBTeam;
        environment: DBEnvironment;
        plan?: DBPlan | undefined;
        integration: DBIntegrationDecrypted;
        request: HttpRequest;
        logContextGetter: LogContextGetter;
    }) {
        this.team = opts.team;
        this.environment = opts.environment;
        this.plan = opts.plan;
        this.integration = opts.integration;
        this.request = opts.request;
        this.logContextGetter = opts.logContextGetter;
    }

    /**
     * Record that this webhook could not be verified, and whether it was let through. The warning is
     * attached to the operations the dispatch and the forward already create rather than logged here.
     */
    markUnverified(unverified: UnverifiedWebhook, outcome: UnverifiedOutcome = 'unenforced'): void {
        if (outcome !== 'rejected') {
            this.unverified = unverified;
        }
        countUnverifiedWebhook({
            accountId: this.team.id,
            environmentId: this.environment.id,
            provider: this.integration.provider,
            reason: unverified.reason,
            outcome
        });
    }

    /**
     * Whether a provider that enforces signatures lets an unverifiable webhook through. The integration's
     * allow_unverified_webhooks is checked before the provider's legacy flag, so the metric shows which
     * accounts still depend on a flag.
     */
    async unverifiedOutcome(flag?: (accountUuid: string) => Promise<boolean>): Promise<Exclude<UnverifiedOutcome, 'unenforced'>> {
        if (this.integration.allow_unverified_webhooks) {
            return 'setting';
        }
        if (flag && (await flag(this.team.uuid))) {
            return 'flag';
        }
        return 'rejected';
    }

    async getConnectionForWebhook(connectionId: string): Promise<{ connectionId: string; metadata: Metadata | null } | null> {
        const { success, response: connection } = await connectionService.getConnection(connectionId, this.integration.unique_key, this.environment.id);

        if (!success || !connection) {
            return null;
        }

        return {
            connectionId: connection.connection_id,
            metadata: 'metadata' in connection ? connection.metadata : null
        };
    }

    async executeScriptForWebhooks({
        payload,
        webhookType,
        webhookHeaderValue,
        webhookTypeValue,
        connectionIdentifier,
        connectionIdentifierValue,
        propName,
        delaySeconds,
        redactRequestBodyFields
    }: {
        payload: Record<string, any>;
        webhookType?: string;
        webhookHeaderValue?: string;
        webhookTypeValue?: string;
        connectionIdentifier?: string;
        connectionIdentifierValue?: string;
        propName?: string;
        delaySeconds?: number;
        redactRequestBodyFields?: readonly string[];
    }): Promise<{ connectionIds: string[]; connectionMetadata: Record<string, Metadata | null> }> {
        let connections: DBConnectionDecrypted[] | null | ConnectionInternal[] = null;

        const identifierValue = connectionIdentifierValue || (connectionIdentifier ? get(payload, connectionIdentifier) : undefined);

        if (!connectionIdentifier && !identifierValue) {
            connections = await connectionService.getConnectionsByEnvironmentAndConfig(this.environment.id, this.integration.unique_key);
        } else if (!identifierValue) {
            return { connectionIds: [], connectionMetadata: {} };
        } else if (propName === 'connectionId') {
            const { success, response: connection } = await connectionService.getConnection(identifierValue, this.integration.unique_key, this.environment.id);

            if (success && connection) {
                connections = [connection];
            }
        } else if (propName && propName.includes('metadata.')) {
            const strippedMetadata = propName.replace('metadata.', '');
            connections = await connectionService.findConnectionsByMetadataValue({
                metadataProperty: strippedMetadata,
                payloadIdentifier: identifierValue,
                configId: this.integration.id,
                environmentId: this.environment.id
            });
        } else {
            connections = await connectionService.findConnectionsByConnectionConfigValue(
                propName || connectionIdentifier || '',
                identifierValue,
                this.environment.id,
                this.integration.id
            );
        }

        if (!connections || connections.length === 0) {
            return { connectionIds: [], connectionMetadata: {} };
        }

        // Disable all webhook executions, but still return the resolved connections.
        if (this.plan && !this.plan.has_webhooks_script) {
            return connectionResult(connections);
        }

        // Use webhookTypeValue if provided (direct value from headers), otherwise extract from payload.
        const type = webhookTypeValue || (webhookType ? get(payload, webhookType) : undefined);
        await dispatchWebhookExecutions({
            context: this.dispatchContext(redactRequestBodyFields),
            connections,
            type,
            webhookHeaderValue,
            payload,
            ...(delaySeconds === undefined ? {} : { delaySeconds })
        });

        return connectionResult(connections);
    }

    private dispatchContext(redactRequestBodyFields: readonly string[] = []): DispatchContext {
        return {
            team: this.team,
            environment: this.environment,
            integration: this.integration,
            request: withoutBodyFields(this.request, redactRequestBodyFields),
            logContextGetter: this.logContextGetter,
            ...(this.unverified ? { unverified: this.unverified } : {})
        };
    }
}

function withoutBodyFields(request: HttpRequest, fields: readonly string[]): HttpRequest {
    const { body } = request;
    if (fields.length === 0 || typeof body !== 'object' || body === null || Array.isArray(body)) {
        return request;
    }
    return { ...request, body: Object.fromEntries(Object.entries(body).filter(([key]) => !fields.includes(key))) };
}

function connectionResult(connections: (DBConnectionDecrypted | ConnectionInternal)[]): {
    connectionIds: string[];
    connectionMetadata: Record<string, Metadata | null>;
} {
    const connectionMetadata = connections.reduce<Record<string, Metadata | null>>((acc, connection) => {
        acc[connection.connection_id] = 'metadata' in connection ? connection.metadata : null;
        return acc;
    }, {});
    return { connectionIds: connections.map((connection) => connection.connection_id), connectionMetadata };
}
