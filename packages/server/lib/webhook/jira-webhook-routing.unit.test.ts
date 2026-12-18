import crypto from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import { logContextGetter } from '@nangohq/logs';
import { seeders } from '@nangohq/shared';
import { getTestConfig } from '@nangohq/shared/lib/seeders/config.seeder.js';

import { InternalNango } from './internal-nango.js';
import * as JiraWebhookRouting from './jira-webhook-routing.js';

const CONNECTION_ID = 'my-connection-id';
const WEBHOOK_SECRET = 'jira-admin-webhook-secret';
const SITE_URL = 'https://acme.atlassian.net';

function getNangoMock({ provider = 'jira', webhookSecret }: { provider?: string; webhookSecret?: string } = {}) {
    const integration = getTestConfig({ provider, ...(webhookSecret ? { custom: { webhookSecret } } : {}) });
    const nango = new InternalNango({
        team: seeders.getTestTeam(),
        environment: seeders.getTestEnvironment(),
        plan: seeders.getTestPlan(),
        integration,
        request: { method: 'POST', path: '/webhook', headers: {}, query: {}, body: null },
        logContextGetter
    });
    const execute = vi.spyOn(nango, 'executeScriptForWebhooks').mockResolvedValue({
        connectionIds: [CONNECTION_ID],
        connectionMetadata: {}
    });
    const markUnverified = vi.spyOn(nango, 'markUnverified').mockImplementation(() => undefined);

    return { nango, execute, markUnverified };
}

function getBody(): Record<string, unknown> {
    return {
        webhookEvent: 'jira:issue_updated',
        timestamp: 1797413494877,
        issue: { id: '10001', key: 'PROJ-1', self: `${SITE_URL}/rest/api/2/10001` }
    };
}

function sign(rawBody: string, secret: string = WEBHOOK_SECRET): Record<string, string> {
    return { 'x-hub-signature': `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}` };
}

describe('Jira webhook routing', () => {
    it.each(['jira'])('routes a signed admin webhook to the connection matching the site baseUrl (%s)', async (provider) => {
        const { nango, execute, markUnverified } = getNangoMock({ provider, webhookSecret: WEBHOOK_SECRET });
        const body = getBody();
        const rawBody = JSON.stringify(body);

        const result = await JiraWebhookRouting.default(nango, sign(rawBody), body, rawBody, {});

        expect(result.isOk()).toBe(true);
        expect(execute).toHaveBeenCalledWith({
            payload: body,
            webhookType: 'webhookEvent',
            connectionIdentifierValue: SITE_URL,
            propName: 'baseUrl'
        });
        expect(markUnverified).not.toHaveBeenCalled();
        expect(result.isOk() && result.value).toMatchObject({ connectionIds: [CONNECTION_ID], toForward: body });
    });

    it('rejects a webhook with an invalid signature', async () => {
        const { nango, execute } = getNangoMock({ provider: 'jira', webhookSecret: WEBHOOK_SECRET });
        const body = getBody();
        const rawBody = JSON.stringify(body);

        const result = await JiraWebhookRouting.default(nango, sign(rawBody, 'wrong-secret'), body, rawBody, {});

        expect(result.isErr() && result.error).toMatchObject({ type: 'webhook_invalid_signature' });
        expect(execute).not.toHaveBeenCalled();
    });

    it('rejects a webhook without a signature when a secret is set', async () => {
        const { nango, execute } = getNangoMock({ provider: 'jira', webhookSecret: WEBHOOK_SECRET });
        const body = getBody();
        const rawBody = JSON.stringify(body);

        const result = await JiraWebhookRouting.default(nango, {}, body, rawBody, {});

        expect(result.isErr() && result.error).toMatchObject({ type: 'webhook_missing_signature' });
        expect(execute).not.toHaveBeenCalled();
    });

    it('marks the webhook as unverified when no secret is set on the integration', async () => {
        const { nango, execute, markUnverified } = getNangoMock({ provider: 'jira' });
        const body = getBody();
        const rawBody = JSON.stringify(body);

        const result = await JiraWebhookRouting.default(nango, {}, body, rawBody, {});

        expect(result.isOk()).toBe(true);
        expect(markUnverified).toHaveBeenCalledWith({ reason: 'jira_missing_webhook_secret' });
        expect(execute).toHaveBeenCalled();
    });

    it('does not route an event without a self link', async () => {
        const { nango, execute } = getNangoMock({ provider: 'jira', webhookSecret: WEBHOOK_SECRET });
        const body = { webhookEvent: 'jira:issue_updated' };
        const rawBody = JSON.stringify(body);

        const result = await JiraWebhookRouting.default(nango, sign(rawBody), body, rawBody, {});

        expect(result.isOk()).toBe(true);
        expect(execute).not.toHaveBeenCalled();
        expect(result.isOk() && result.value).toMatchObject({ connectionIds: [] });
    });
});
