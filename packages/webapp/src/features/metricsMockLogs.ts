import { buildScenarioHistogram, metricsScenarios, useMetricsScenarioStore } from './metricsScenarios';

import type { MetricsScenario } from './metricsScenarios';
import type {
    ConcatOperationList,
    InsightsHistogramEntry,
    MessageRow,
    OperationList,
    OperationRow,
    OperationState,
    PostInsights,
    SearchMessages,
    SearchOperations
} from '@nangohq/types';

type InsightsType = PostInsights['Body']['type'];

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MAX_PER_BUCKET = 300;

const INSIGHTS_TYPES: InsightsType[] = ['sync:run', 'tool', 'proxy', 'webhook:incoming', 'webhook:forward', 'auth:create_connection'];
const STATES: OperationState[] = ['success', 'failed', 'timeout', 'cancelled', 'running', 'waiting'];

const MESSAGES: Partial<Record<ConcatOperationList, string>> = {
    'sync:run': 'Sync executed',
    'tool:call': 'Tool called',
    'action:run': 'Action',
    'proxy:call': 'Proxy',
    'webhook:incoming': 'External webhook executed',
    'webhook:forward': 'External webhook forwarded',
    'auth:create_connection': 'Connection created'
};

type Quantiles = [p50: number, p90: number, p99: number];
const DURATION_MS: Partial<Record<OperationList['type'], Quantiles>> = {
    proxy: [255, 758, 3_605],
    webhook: [136, 1_899, 8_871],
    sync: [947, 5_605, 72_514],
    action: [1_258, 3_482, 24_127],
    auth: [3_000, 13_303, 60_006],
    tool: [2_235, 4_598, 8_563]
};
const LINES: Partial<Record<OperationList['type'], Quantiles>> = {
    proxy: [3, 6, 14],
    webhook: [4, 8, 20],
    sync: [12, 40, 90],
    action: [8, 20, 50],
    auth: [3, 6, 14],
    tool: [4, 10, 24]
};

const INTEGRATIONS: { key: string; host: string; models: string[] }[] = [
    { key: 'salesforce', host: 'acme.my.salesforce.com/services/data/v60.0', models: ['Contact', 'Account', 'Opportunity', 'Lead'] },
    { key: 'hubspot', host: 'api.hubapi.com/crm/v3/objects', models: ['Contact', 'Company', 'Deal'] },
    { key: 'google-calendar', host: 'www.googleapis.com/calendar/v3', models: ['Event', 'Calendar'] },
    { key: 'google-drive', host: 'www.googleapis.com/drive/v3', models: ['File', 'Folder'] },
    { key: 'slack', host: 'slack.com/api', models: ['Message', 'Channel', 'User'] },
    { key: 'github', host: 'api.github.com', models: ['Issue', 'PullRequest', 'Repository'] },
    { key: 'notion', host: 'api.notion.com/v1', models: ['Page', 'Database'] },
    { key: 'linear', host: 'api.linear.app', models: ['Issue', 'Project', 'Cycle'] },
    { key: 'jira', host: 'api.atlassian.com/ex/jira/rest/api/3', models: ['Issue', 'Project', 'Sprint'] },
    { key: 'zendesk', host: 'acme.zendesk.com/api/v2', models: ['Ticket', 'User'] },
    { key: 'intercom', host: 'api.intercom.io', models: ['Conversation', 'Contact'] },
    { key: 'shopify', host: 'acme.myshopify.com/admin/api/2024-10', models: ['Order', 'Product', 'Customer'] }
];
const INTEGRATION_WEIGHTS = [10, 9, 6, 5, 8, 6, 4, 5, 4, 3, 3, 2];

function hash(str: string): number {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
        h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
        h = (h << 13) | (h >>> 19);
    }
    return h >>> 0;
}

function rng(seed: string): () => number {
    let a = hash(seed);
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function weighted<T>(rand: () => number, items: readonly (readonly [T, number])[]): T {
    const total = items.reduce((sum, [, w]) => sum + w, 0);
    let r = rand() * total;
    for (const [item, w] of items) {
        r -= w;
        if (r <= 0) {
            return item;
        }
    }
    return items[items.length - 1]![0];
}

function pick<T>(rand: () => number, arr: readonly T[]): T {
    return arr[Math.floor(rand() * arr.length)]!;
}

function randInt(rand: () => number, min: number, max: number): number {
    return min + Math.floor(rand() * (max - min + 1));
}

function fromQuantiles(rand: () => number, [p50, p90, p99]: Quantiles): number {
    const knots: [number, number][] = [
        [0, Math.max(p50 / 20, 1)],
        [0.5, p50],
        [0.9, p90],
        [0.99, p99],
        [1, p99 * 2]
    ];
    const u = rand();
    for (let i = 1; i < knots.length; i++) {
        const [u0, v0] = knots[i - 1]!;
        const [u1, v1] = knots[i]!;
        if (u <= u1) {
            const t = (u - u0) / (u1 - u0);
            return Math.exp(Math.log(v0) + t * (Math.log(v1) - Math.log(v0)));
        }
    }
    return p99 * 2;
}

function uuid(rand: () => number): string {
    const hex = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16)).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
}

function shortId(rand: () => number, length: number): string {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    return Array.from({ length }, () => pick(rand, chars.split(''))).join('');
}

function kebab(model: string): string {
    return model.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

function plural(word: string): string {
    return word.endsWith('y') ? `${word.slice(0, -1)}ies` : `${word}s`;
}

function operationFor(type: InsightsType, rand: () => number): OperationList {
    switch (type) {
        case 'sync:run':
            return { type: 'sync', action: 'run' };
        case 'tool':
        case 'action':
            return rand() < 0.7 ? { type: 'tool', action: 'call' } : { type: 'action', action: 'run' };
        case 'proxy':
            return { type: 'proxy', action: 'call' };
        case 'webhook:incoming':
            return { type: 'webhook', action: 'incoming' };
        case 'webhook:forward':
            return { type: 'webhook', action: 'forward' };
        case 'auth:create_connection':
            return { type: 'auth', action: 'create_connection' };
    }
}

function typeMatches(requested: string[] | undefined, op: OperationList): boolean {
    if (!requested || requested.length === 0 || requested.includes('all')) {
        return true;
    }
    const concat = `${op.type}:${op.action}`;
    return requested.some((t) => t === concat || t === op.type);
}

interface Ref {
    day: string;
    typeIndex: number;
    state: OperationState;
    index: number;
}

function refId({ day, typeIndex, state, index }: Ref): string {
    const packed = Number(`${day.replaceAll('-', '')}${typeIndex}${STATES.indexOf(state)}${String(index).padStart(5, '0')}`);
    return `${packed.toString(36)}${shortId(rng(`${day}${typeIndex}${state}${index}`), 8).toLowerCase()}`;
}

function parseId(id: string): Ref | null {
    const packed = parseInt(id.slice(0, -8), 36);
    const digits = String(packed);
    if (!/^20\d{13}$/.test(digits)) {
        return null;
    }
    const state = STATES[Number(digits.slice(9, 10))];
    if (!state) {
        return null;
    }
    return {
        day: `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`,
        typeIndex: Number(digits.slice(8, 9)),
        state,
        index: Number(digits.slice(10))
    };
}

function createdAtFor(ref: Ref, now: number): number {
    const start = Date.parse(`${ref.day}T00:00:00.000Z`);
    const rand = rng(`${refId(ref)}:time`);
    if (ref.state === 'running' || ref.state === 'waiting') {
        return now - Math.round(rand() * 4 * 60_000) - 1000;
    }
    const span = Math.min(DAY, now - start - 10 * 60_000);
    return start + Math.floor(rand() * Math.max(span, 60_000));
}

function buildRow(ref: Ref, now: number): OperationRow {
    const type = INSIGHTS_TYPES[ref.typeIndex] ?? 'proxy';
    const rand = rng(refId(ref));
    const op = operationFor(type, rand);
    const integration = weighted(
        rand,
        INTEGRATIONS.map((i, idx) => [i, INTEGRATION_WEIGHTS[idx] ?? 1] as const)
    );
    const model = pick(rand, integration.models);
    let name: string | undefined;
    if (op.type === 'sync') {
        name = plural(kebab(model));
    } else if (op.type === 'action' || op.type === 'tool') {
        name = `${pick(rand, ['create', 'update', 'get', 'list'])}-${kebab(model)}`;
    } else if (op.type === 'webhook' && op.action === 'incoming') {
        name = `${kebab(model)}-webhook`;
    }
    const createdAt = createdAtFor(ref, now);
    const durationMs = Math.round(fromQuantiles(rand, DURATION_MS[op.type] ?? [500, 2000, 8000]));
    const finished = ref.state !== 'running' && ref.state !== 'waiting';
    const endedAt = finished ? Math.min(createdAt + durationMs, now) : null;
    const errorMessage = finalErrorMessage(op, ref.state, rand);
    const id = refId(ref);
    return {
        id,
        source: 'internal',
        level: ref.state === 'failed' || ref.state === 'timeout' ? 'error' : 'info',
        type: 'operation',
        message: MESSAGES[`${op.type}:${op.action}` as ConcatOperationList] ?? 'Operation',
        operation: op,
        state: ref.state,
        accountId: 1,
        accountName: 'Acme',
        environmentId: 1,
        environmentName: 'prod',
        providerName: integration.key,
        integrationId: 1000 + INTEGRATIONS.indexOf(integration),
        integrationName: integration.key,
        connectionId: randInt(rand, 1000, 99999),
        connectionName: uuid(rand),
        endUserId: rand() < 0.7 ? `user_${randInt(rand, 1000, 99999)}` : undefined,
        syncConfigId: name ? randInt(rand, 100, 999) : undefined,
        syncConfigName: name,
        actor: op.type === 'tool' ? { kind: 'session', id: `as_${shortId(rand, 12)}` } : undefined,
        error: ref.state === 'failed' || ref.state === 'timeout' || ref.state === 'cancelled' ? { name: 'Error', message: errorMessage } : undefined,
        createdAt: new Date(createdAt).toISOString(),
        updatedAt: new Date(endedAt ?? now).toISOString(),
        startedAt: ref.state === 'waiting' ? null : new Date(createdAt).toISOString(),
        endedAt: endedAt ? new Date(endedAt).toISOString() : null,
        expiresAt: new Date(createdAt + 15 * DAY).toISOString(),
        durationMs: endedAt ? endedAt - createdAt : undefined
    };
}

function finalErrorMessage(op: OperationList, state: OperationState, rand: () => number): string {
    if (state === 'cancelled') {
        return 'Execution was cancelled';
    }
    if (state === 'timeout') {
        return 'Execution timed out';
    }
    if (op.type === 'proxy') {
        return 'Proxy request failed';
    }
    if (op.type === 'webhook' && op.action === 'forward') {
        return 'Webhook endpoint responded with status code 503';
    }
    if (op.type === 'auth') {
        return pick(rand, ['The user denied access', 'Invalid OAuth state', 'Token exchange failed with status code 400']);
    }
    return pick(rand, [
        'Request failed with status code 500',
        'Request failed with status code 401',
        "Script failed: Cannot read properties of undefined (reading 'id')",
        'Invalid output'
    ]);
}

function buildLines(row: OperationRow): MessageRow[] {
    const rand = rng(`${row.id}:lines`);
    const op = row.operation;
    const integration = INTEGRATIONS.find((i) => i.key === row.integrationName) ?? INTEGRATIONS[0]!;
    const start = Date.parse(row.createdAt);
    const end = row.endedAt ? Date.parse(row.endedAt) : Date.now();
    const duration = Math.max(end - start, 50);
    const failed = row.state === 'failed' || row.state === 'timeout' || row.state === 'cancelled';
    const count = Math.max(failed ? 2 : 1, Math.round(fromQuantiles(rand, LINES[op.type] ?? [4, 10, 24])));
    const base = { parentId: row.id, accountId: row.accountId, source: 'internal' as const };
    const lines: MessageRow[] = [];
    const log = (level: MessageRow['level'], message: string, at: number, extra: Partial<MessageRow> = {}): MessageRow => ({
        id: `${row.id}_${lines.length}`,
        ...base,
        level,
        type: 'log',
        message,
        createdAt: new Date(at).toISOString(),
        ...extra
    });
    const http = (at: number, forceError: boolean): MessageRow => {
        let method = 'GET';
        if (op.type === 'action' || op.type === 'tool') {
            method = pick(rand, ['GET', 'POST', 'POST', 'PATCH']);
        } else if (op.type === 'proxy') {
            method = pick(rand, ['GET', 'GET', 'GET', 'POST', 'PUT', 'PATCH']);
        } else if (op.type === 'webhook' || op.type === 'auth') {
            method = 'POST';
        }
        let url = `https://${integration.host}/${plural(kebab(pick(rand, integration.models)))}`;
        if (op.type === 'webhook' && op.action === 'forward') {
            url = 'https://hooks.acme.com/nango/webhooks';
        } else if (op.type === 'auth') {
            url = `https://${integration.host.split('/')[0]}/oauth/token`;
        } else if (method === 'GET' && rand() < 0.5) {
            url += `?limit=100&cursor=${shortId(rand, 12)}`;
        }
        let code = weighted(rand, [
            [200, 0.9],
            [201, 0.05],
            [429, 0.04],
            [404, 0.01]
        ] as const) as number;
        if (forceError) {
            code = pick(rand, [400, 401, 500, 502, 503]);
        }
        let level: MessageRow['level'] = 'info';
        if (code === 429) {
            level = 'warn';
        } else if (code >= 400) {
            level = 'error';
        }
        const ms = Math.round(fromQuantiles(rand, [180, 700, 3_000]));
        let context: MessageRow['context'] = 'script';
        if (op.type === 'proxy') {
            context = 'proxy';
        } else if (op.type === 'webhook') {
            context = 'webhook';
        } else if (op.type === 'auth') {
            context = 'auth';
        }
        return {
            id: `${row.id}_${lines.length}`,
            ...base,
            level,
            type: 'http',
            message: `${method} ${url}`,
            context,
            request: { url, method, headers: { 'Content-Type': 'application/json', Authorization: 'REDACTED' } },
            response: { code, headers: { 'Content-Type': 'application/json' } },
            retry: code === 429 ? { attempt: randInt(rand, 1, 3), max: 3, waited: randInt(rand, 1, 30) * 1000 } : undefined,
            createdAt: new Date(at).toISOString(),
            endedAt: new Date(at + ms).toISOString(),
            durationMs: ms
        };
    };

    for (let i = 0; i < count; i++) {
        const at = start + Math.round((duration * i) / count);
        const last = i === count - 1 && count > 1;
        const model = pick(rand, integration.models);
        if (i === 0 && op.type !== 'proxy') {
            lines.push(log('info', firstLine(op, row.syncConfigName, integration.key), at));
        } else if (last && failed) {
            if (op.type === 'proxy' && row.state === 'failed') {
                lines.push(http(at, true));
            } else {
                const message = row.error?.message ?? 'Execution failed';
                lines.push(log('error', message, at, { error: { name: 'Error', message } }));
            }
        } else if (rand() < 0.6) {
            lines.push(http(at, false));
        } else if (op.type === 'sync' && rand() < 0.5) {
            const added = randInt(rand, 0, 80);
            const updated = randInt(rand, 0, 100 - added);
            lines.push(
                log('info', `Batch saved ${added + updated} ${model} records`, at, {
                    persistResults: {
                        model,
                        added,
                        addedKeys: [],
                        updated,
                        updatedKeys: [],
                        unchanged: 0,
                        unchangedKeys: [],
                        deleted: 0,
                        deleteKeys: []
                    }
                })
            );
        } else if (rand() < 0.12) {
            lines.push(
                log(
                    'warn',
                    pick(rand, [`Rate limited by ${integration.key}, retrying in ${randInt(rand, 1, 30)}s`, `Skipping ${model} record without an id`]),
                    at
                )
            );
        } else {
            lines.push(
                log(
                    'info',
                    pick(rand, [`Fetched page of ${model} records`, `Processing ${randInt(rand, 10, 500)} ${model} records`, 'Continuing from saved cursor']),
                    at
                )
            );
        }
    }
    return lines;
}

function firstLine(op: OperationList, name: string | undefined, integration: string): string {
    switch (op.type) {
        case 'sync':
            return `Starting sync "${name}"`;
        case 'action':
            return `Running action "${name}"`;
        case 'tool':
            return `Calling tool "${name}"`;
        case 'webhook':
            return op.action === 'incoming' ? `Received webhook from ${integration}` : 'Sending webhook';
        case 'auth':
            return 'Starting connection flow';
        default:
            return 'Operation started';
    }
}

function histogram(scenario: MetricsScenario, type: InsightsType, now: Date): InsightsHistogramEntry[] {
    return buildScenarioHistogram(scenario, type, now);
}

function searchOperations(scenario: MetricsScenario, body: SearchOperations['Body']): SearchOperations['Success'] {
    const nowDate = new Date();
    const now = nowDate.getTime();
    if (body.ids && body.ids.length > 0) {
        const data = body.ids.flatMap((id) => {
            const ref = parseId(id);
            return ref ? [buildRow(ref, now)] : [];
        });
        return { data, pagination: { total: data.length, cursor: null } };
    }

    const from = body.period ? Date.parse(body.period.from) : 0;
    const to = body.period ? Date.parse(body.period.to) : now;
    const states = body.states && !body.states.includes('all') ? body.states : null;
    const integrations = body.integrations && !body.integrations.includes('all') ? body.integrations : null;
    const connections = body.connections && !body.connections.includes('all') ? body.connections : null;
    const syncs = body.syncs && !body.syncs.includes('all') ? body.syncs : null;
    const needsRow = Boolean(integrations || connections || syncs || body.search);
    const search = body.search?.toLowerCase();

    const refs: { ref: Ref; createdAt: number }[] = [];
    let total = 0;
    INSIGHTS_TYPES.forEach((type, typeIndex) => {
        for (const entry of histogram(scenario, type, nowDate)) {
            for (const state of STATES) {
                if (states && !states.includes(state)) {
                    continue;
                }
                const count = entry[state as keyof InsightsHistogramEntry] as number;
                if (!count) {
                    continue;
                }
                let matched = 0;
                for (let index = 0; index < Math.min(count, MAX_PER_BUCKET); index++) {
                    const ref: Ref = { day: entry.key, typeIndex, state, index };
                    const createdAt = createdAtFor(ref, now);
                    if (createdAt < from || createdAt > to) {
                        continue;
                    }
                    if (!typeMatches(body.types, operationFor(type, rng(refId(ref))))) {
                        continue;
                    }
                    if (needsRow) {
                        const row = buildRow(ref, now);
                        if (integrations && !integrations.includes(row.integrationName ?? '')) continue;
                        if (connections && !connections.includes(row.connectionName ?? '')) continue;
                        if (syncs && !syncs.includes(row.syncConfigName ?? '')) continue;
                        if (search && !`${row.message} ${row.integrationName} ${row.connectionName} ${row.syncConfigName ?? ''}`.toLowerCase().includes(search))
                            continue;
                    }
                    refs.push({ ref, createdAt });
                    matched++;
                }
                total += count > MAX_PER_BUCKET && matched > 0 ? Math.round((matched / MAX_PER_BUCKET) * count) : matched;
            }
        }
    });

    refs.sort((a, b) => b.createdAt - a.createdAt);
    const offset = body.cursor ? Number(body.cursor) : 0;
    const limit = body.limit ?? 100;
    const page = refs.slice(offset, offset + limit);
    const next = offset + limit < refs.length ? String(offset + limit) : null;
    return { data: page.map(({ ref }) => buildRow(ref, now)), pagination: { total, cursor: next } };
}

function searchMessages(body: SearchMessages['Body']): SearchMessages['Success'] {
    const ref = parseId(body.operationId);
    if (!ref) {
        return { data: [], pagination: { total: 0, cursorBefore: null, cursorAfter: null } };
    }
    const all = buildLines(buildRow(ref, Date.now()));
    const levelCounts = { debug: 0, info: 0, warn: 0, error: 0 };
    for (const line of all) {
        levelCounts[line.level]++;
    }
    const search = body.search?.toLowerCase();
    let data = all.filter((line) => (!body.levels || body.levels.includes(line.level)) && (!search || line.message.toLowerCase().includes(search)));
    if (body.order !== 'asc') {
        data = [...data].reverse();
    }
    return { data, pagination: { total: data.length, cursorBefore: null, cursorAfter: null }, levelCounts };
}

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export function mockLogsResponse(url: URL, init?: RequestInit): Response | null {
    const scenarioId = useMetricsScenarioStore.getState().scenarioId;
    const scenario = metricsScenarios.find((s) => s.id === scenarioId);
    if (!scenario || scenario.state || !url.pathname.startsWith('/api/v1/logs/')) {
        return null;
    }
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};

    if (url.pathname === '/api/v1/logs/operations') {
        return json(searchOperations(scenario, body as SearchOperations['Body']));
    }
    const operationMatch = /^\/api\/v1\/logs\/operations\/([^/]+)$/.exec(url.pathname);
    if (operationMatch?.[1]) {
        const ref = parseId(decodeURIComponent(operationMatch[1]));
        return ref ? json({ data: buildRow(ref, Date.now()) }) : null;
    }
    if (url.pathname === '/api/v1/logs/messages') {
        return json(searchMessages(body as SearchMessages['Body']));
    }
    if (url.pathname === '/api/v1/logs/filters') {
        const category = body['category'];
        if (category === 'integration') {
            return json({ data: INTEGRATIONS.map((i, idx) => ({ key: i.key, doc_count: (INTEGRATION_WEIGHTS[idx] ?? 1) * 37 })) });
        }
        return json({ data: [] });
    }
    return null;
}
