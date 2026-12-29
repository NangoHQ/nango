import { randomUUID } from 'node:crypto';
import { request } from 'node:http';

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '@nangohq/database';
import * as keystore from '@nangohq/keystore';
import { customerKeyService, Orchestrator, seeders } from '@nangohq/shared';
import { Ok } from '@nangohq/utils';

import { runServer } from '../../utils/tests.js';

import type { DBSyncConfig } from '@nangohq/types';
import type { JSONSchema7 } from 'json-schema';

// Whatever input REST /action/trigger accepts, every MCP entry point must accept too,
// and hand to the action unchanged (INC-139). Only a string sent where the schema
// expects structured input is rejected over MCP (NAN-8405).

let api: Awaited<ReturnType<typeof runServer>>;

const integrationId = 'github';
const actionName = 'create-ticket';
const connectionId = 'parity-connection';
const sessionToolName = `${integrationId}__${actionName}`;
const purpose = { goal: 'open a ticket for the customer', intent: 'create the ticket' };

const strictSchema: { definitions: Record<string, JSONSchema7> } = {
    definitions: {
        CreateTicketInput: {
            type: 'object',
            properties: {
                title: { type: 'string', minLength: 1 },
                meta: { type: 'object', properties: { priority: { type: 'number' } }, additionalProperties: false }
            },
            required: ['title'],
            additionalProperties: false
        }
    }
};

const objectInputs: { name: string; input: Record<string, unknown> }[] = [
    { name: 'valid input', input: { title: 'Broken sync' } },
    { name: 'an undeclared property', input: { title: 'Broken sync', scope: 'tenant-42' } },
    { name: 'an undeclared nested property', input: { title: 'Broken sync', meta: { priority: 1, source: 'agent' } } },
    { name: 'an undeclared null property', input: { title: 'Broken sync', scope: null } },
    { name: 'a missing required property', input: {} },
    { name: 'a wrong property type', input: { title: 123 } },
    { name: 'a failed constraint', input: { title: '' } }
];

const nonObjectInputs: { name: string; input: unknown }[] = [
    { name: 'an array', input: [{ title: 'Broken sync' }] },
    { name: 'a number', input: 42 },
    { name: 'null', input: null }
];

interface Tenant {
    apiKey: string;
    sessionToken: string;
    sessionMcpPath: string;
}

type Call = (tenant: Tenant, input: unknown) => Promise<{ ok: boolean; body: unknown }>;

async function rest(tenant: Tenant, input: unknown) {
    const res = await api.fetch('/action/trigger', {
        method: 'POST',
        token: tenant.apiKey,
        body: { action_name: actionName, input },
        headers: { 'provider-config-key': integrationId, 'connection-id': connectionId }
    });
    return { ok: res.res.status === 200, body: res.json };
}

async function callMcpTool({ token, path, host, name, args }: { token: string; path: string; host?: string | undefined; name: string; args: unknown }) {
    const res = await mcpPost({ token, path, host, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } });
    return { ok: res.status === 200 && res.json.result !== undefined && res.json.result.isError !== true, body: res.json };
}

const managementHost = 'mcp-test.nango.dev';

const mcpEntryPoints: { name: string; acceptsAnyRoot: boolean; call: Call }[] = [
    {
        name: 'management tools_call',
        acceptsAnyRoot: true,
        call: (tenant, input) =>
            callMcpTool({
                token: tenant.apiKey,
                path: '/mcp',
                host: managementHost,
                name: 'tools_call',
                args: { integration_id: integrationId, connection_id: connectionId, name: actionName, input }
            })
    },
    {
        name: 'management actions_trigger',
        acceptsAnyRoot: true,
        call: (tenant, input) =>
            callMcpTool({
                token: tenant.apiKey,
                path: '/mcp',
                host: managementHost,
                name: 'actions_trigger',
                args: { integration_id: integrationId, connection_id: connectionId, action_name: actionName, input }
            })
    },
    {
        name: 'agent session nango_execute',
        acceptsAnyRoot: true,
        call: (tenant, input) =>
            callMcpTool({ token: tenant.sessionToken, path: tenant.sessionMcpPath, name: 'nango_execute', args: { tool: sessionToolName, input, ...purpose } })
    },
    {
        name: 'agent session direct call with wrapped input',
        acceptsAnyRoot: true,
        call: (tenant, input) => callMcpTool({ token: tenant.sessionToken, path: tenant.sessionMcpPath, name: sessionToolName, args: { input, ...purpose } })
    },
    {
        // MCP tool arguments are always an object, so the input is the arguments themselves.
        name: 'agent session direct call with bare input',
        acceptsAnyRoot: false,
        call: (tenant, input) => callMcpTool({ token: tenant.sessionToken, path: tenant.sessionMcpPath, name: sessionToolName, args: input })
    },
    {
        name: 'connection MCP',
        acceptsAnyRoot: false,
        call: async (tenant, input) => {
            const res = await mcpPost({
                token: tenant.apiKey,
                path: '/mcp',
                headers: { 'provider-config-key': integrationId, 'connection-id': connectionId },
                body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: actionName, arguments: input } }
            });
            return { ok: res.status === 200 && res.json.result !== undefined && res.json.result.isError !== true, body: res.json };
        }
    }
];

describe('action input parity between REST and MCP', () => {
    let tenant: Tenant;

    beforeAll(async () => {
        api = await runServer();
        await keystore.migrate(db.knex);
        tenant = await seedTenant();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    afterAll(() => {
        api.server.close();
    });

    describe.each(mcpEntryPoints)('$name', ({ call, acceptsAnyRoot }) => {
        const inputs = acceptsAnyRoot ? [...objectInputs, ...nonObjectInputs] : objectInputs;

        it.each(inputs)('passes $name to the action exactly as REST does', async ({ input }) => {
            const triggerAction = mockTriggerAction();

            const viaRest = await rest(tenant, input);
            expect(viaRest.ok, JSON.stringify(viaRest.body)).toBe(true);
            const viaMcp = await call(tenant, input);
            expect(viaMcp.ok, JSON.stringify(viaMcp.body)).toBe(true);

            expect(triggerAction).toHaveBeenCalledTimes(2);
            const [restInput, mcpInput] = triggerAction.mock.calls.map(([args]) => args.input);
            expect(restInput).toStrictEqual(input);
            expect(mcpInput).toStrictEqual(restInput);
        });

        if (acceptsAnyRoot) {
            // The one deliberate difference: the action would read every field of the string as undefined.
            it('rejects a JSON-encoded object that REST passes through', async () => {
                const triggerAction = mockTriggerAction();
                const input = JSON.stringify({ title: 'Broken sync' });

                expect((await rest(tenant, input)).ok).toBe(true);
                const viaMcp = await call(tenant, input);

                expect(viaMcp.ok).toBe(false);
                expect(JSON.stringify(viaMcp.body)).toContain('Retry with the JSON object or array');
                expect(triggerAction).toHaveBeenCalledOnce();
            });
        }
    });
});

function mockTriggerAction() {
    return vi.spyOn(Orchestrator.prototype, 'triggerAction').mockResolvedValue(Ok({ data: { created: true } }));
}

async function seedTenant(): Promise<Tenant> {
    const seed = await seeders.seedAccountEnvAndUser();
    const apiKey = (
        await customerKeyService.createApiKey(db.knex, {
            accountId: seed.account.id,
            environmentId: seed.env.id,
            displayName: `parity-${randomUUID()}`,
            scopes: ['environment:*']
        })
    ).unwrap();

    const integration = await seeders.createConfigSeed(seed.env, integrationId, 'github');
    await seeders.createConnectionSeed({ env: seed.env, provider: integrationId, connectionId, tags: { tenant: 'acme' } });
    await db.knex.from<DBSyncConfig>('_nango_sync_configs').insert({
        environment_id: seed.env.id,
        nango_config_id: integration.id!,
        sync_name: actionName,
        type: 'action',
        file_location: 'file_location',
        version: '0.0.1',
        source: 'repo',
        runs: null,
        track_deletes: false,
        auto_start: false,
        webhook_subscriptions: [],
        models: [],
        input: 'CreateTicketInput',
        models_json_schema: strictSchema,
        metadata: { description: 'Open a ticket for a customer.' },
        active: true,
        enabled: true,
        deleted: false,
        deleted_at: null
    });

    const session = await api.fetch('/sessions', {
        method: 'POST',
        token: apiKey.secret,
        body: { tenant: { connections: { any: [{ tags: { tenant: 'acme' } }] } }, pinned_tools: { [integrationId]: [actionName] } }
    });
    if ('error' in session.json) {
        throw new Error(`Failed to create agent session: ${JSON.stringify(session.json.error)}`);
    }

    return {
        apiKey: apiKey.secret,
        sessionToken: session.json.data.session_token,
        sessionMcpPath: new URL(session.json.data.mcp_url).pathname
    };
}

async function mcpPost({
    token,
    path,
    host,
    headers = {},
    body
}: {
    token: string;
    path: string;
    host?: string | undefined;
    headers?: Record<string, string>;
    body: Record<string, unknown>;
}): Promise<{ status: number; json: any }> {
    const url = new URL(path, api.url);
    const requestHeaders: Record<string, string> = {
        ...headers,
        Authorization: `Bearer ${token}`,
        Accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        ...(host ? { Host: host } : {})
    };

    return await new Promise((resolve, reject) => {
        const req = request({ hostname: url.hostname, port: url.port, path: url.pathname, method: 'POST', headers: requestHeaders }, (res) => {
            let data = '';
            res.setEncoding('utf8');
            res.on('data', (chunk) => {
                data += chunk;
            });
            res.on('end', () => {
                try {
                    resolve({ status: res.statusCode ?? 0, json: parseMcpResponse(data) });
                } catch (err) {
                    reject(err);
                }
            });
        });
        req.on('error', reject);
        req.write(JSON.stringify(body));
        req.end();
    });
}

function parseMcpResponse(data: string): any {
    const trimmed = data.trim();
    if (!trimmed) {
        return {};
    }
    if (!trimmed.startsWith('event:') && !trimmed.startsWith('data:')) {
        return JSON.parse(trimmed);
    }
    for (const event of trimmed.split(/\r?\n\r?\n/)) {
        const payload = event
            .split(/\r?\n/)
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice('data:'.length).trimStart())
            .join('\n');
        if (payload) {
            return JSON.parse(payload);
        }
    }
    throw new Error('MCP SSE response did not contain a data payload');
}
