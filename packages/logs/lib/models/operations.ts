import { isTest } from '@nangohq/utils';

import { getLogsIngestPipelineId, indexOperations } from '../es/schema.js';
import { client } from '../storage/client.js';
import { throwLogsNotFound } from '../utils.js';
import { createCursor, getOperationUpdateIndex, parseCursor } from './helpers.js';

import type { estypes } from '@elastic/elasticsearch';
import type {
    OperationRow,
    SearchFiltersCategory,
    SearchOperationsAgentSession,
    SearchOperationsConnection,
    SearchOperationsIntegration,
    SearchOperationsState,
    SearchOperationsSync,
    SearchOperationsType,
    SearchPeriod
} from '@nangohq/types';
import type { SetRequired } from 'type-fest';

export interface ListOperations {
    count: number;
    items: OperationRow[];
    cursor: string | null;
}

export interface ListFilters {
    items: { key: string; doc_count: number }[];
}

/**
 * Create one operation
 */
export async function createOperation(row: OperationRow): Promise<{ index: string }> {
    const res = await client.create<OperationRow>({
        index: indexOperations.index,
        id: row.id,
        document: row,
        refresh: isTest,
        pipeline: getLogsIngestPipelineId(indexOperations.index)
    });
    return { index: res._index };
}

/**
 * List operations
 */
export async function listOperations(opts: {
    accountId: number;
    environmentId?: number;
    limit: number;
    states?: SearchOperationsState[] | undefined;
    types?: SearchOperationsType[] | undefined;
    integrations?: SearchOperationsIntegration[] | undefined;
    connections?: SearchOperationsConnection[] | undefined;
    syncs?: SearchOperationsSync[] | undefined;
    agentSessions?: SearchOperationsAgentSession[] | undefined;
    period?: SearchPeriod | undefined;
    ids?: string[] | undefined;
    cursor?: string | null | undefined;
}): Promise<ListOperations> {
    const query: estypes.QueryDslQueryContainer = {
        bool: {
            must: [{ term: { accountId: opts.accountId } }],
            should: []
        }
    };

    if (opts.environmentId) {
        (query.bool!.must as estypes.QueryDslQueryContainer[]).push({ term: { environmentId: opts.environmentId } });
    }

    if (opts.states && (opts.states.length > 1 || opts.states[0] !== 'all')) {
        // Where or
        (query.bool!.must as estypes.QueryDslQueryContainer[]).push({
            bool: {
                should: opts.states.map((state) => {
                    return { term: { state } };
                })
            }
        });
    }

    if (opts.integrations && (opts.integrations.length > 1 || opts.integrations[0] !== 'all')) {
        // Where or
        (query.bool!.must as estypes.QueryDslQueryContainer[]).push({
            bool: {
                should: opts.integrations.map((integration) => {
                    return { term: { 'integrationName.keyword': integration } };
                })
            }
        });
    }

    if (opts.connections && (opts.connections.length > 1 || opts.connections[0] !== 'all')) {
        // Where or
        (query.bool!.must as estypes.QueryDslQueryContainer[]).push({
            bool: {
                should: opts.connections.map((connection) => {
                    return { term: { 'connectionName.keyword': connection } };
                })
            }
        });
    }

    if (opts.syncs && (opts.syncs.length > 1 || opts.syncs[0] !== 'all')) {
        // Where or
        (query.bool!.must as estypes.QueryDslQueryContainer[]).push({
            bool: {
                should: opts.syncs.map((sync) => {
                    return { term: { 'syncConfigName.keyword': sync } };
                })
            }
        });
    }

    if (opts.agentSessions?.length && (opts.agentSessions.length > 1 || opts.agentSessions[0] !== 'all')) {
        // Adding a must alongside the should resets minimum_should_match to 0, so it has to be explicit
        (query.bool!.must as estypes.QueryDslQueryContainer[]).push({
            bool: {
                must: [{ term: { 'actor.kind': 'session' } }],
                should: opts.agentSessions.map((agentSession) => {
                    return { term: { 'actor.id': agentSession } };
                }),
                minimum_should_match: 1
            }
        });
    }

    if (opts.types && (opts.types.length > 1 || opts.types[0] !== 'all')) {
        const types: estypes.QueryDslQueryContainer[] = [];
        for (const couple of opts.types) {
            const [type, action] = couple.split(':');
            if (action && type) {
                types.push({ bool: { must: [{ term: { 'operation.action': action } }, { term: { 'operation.type': type } }], should: [] } });
            } else if (type) {
                types.push({ term: { 'operation.type': type } });
            }
        }
        // Where or
        (query.bool!.must as estypes.QueryDslQueryContainer[]).push({
            bool: {
                should: types
            }
        });
    }

    if (opts.period) {
        (query.bool!.must as estypes.QueryDslQueryContainer[]).push({
            range: {
                createdAt: { gte: opts.period.from, lte: opts.period.to }
            }
        });
    }

    if (opts.ids) {
        (query.bool!.must as estypes.QueryDslQueryContainer[]).push({ terms: { id: opts.ids } });
    }

    const cursor = opts.cursor ? parseCursor(opts.cursor) : undefined;
    const res = await client.search<OperationRow>({
        index: indexOperations.index,
        size: opts.limit,
        sort: [{ createdAt: 'desc' }, 'id'],
        track_total_hits: true,
        search_after: cursor,
        query
    });
    const hits = res.hits;

    const total = typeof hits.total === 'object' ? hits.total.value : hits.hits.length;
    const totalPage = hits.hits.length;
    return {
        count: total,
        items: hits.hits.map((hit) => {
            return hit._source!;
        }),
        cursor: totalPage > 0 && total > totalPage && opts.limit <= totalPage ? createCursor(hits.hits[hits.hits.length - 1]!) : null
    };
}

/**
 * Get a single operation
 */
export async function getOperation(opts: { id: OperationRow['id']; indexName?: string | null }): Promise<OperationRow> {
    if (opts.indexName) {
        const res = await client.get<OperationRow>({ index: opts.indexName, id: opts.id });
        return res._source!;
    }

    // Can't perform a getById because we don't know in which index the operation is in
    const res = await client.search<OperationRow>({
        index: indexOperations.index,
        size: 1,
        query: {
            term: { id: opts.id }
        }
    });
    if (res.hits.hits.length <= 0) {
        throwLogsNotFound();
    }
    return res.hits.hits[0]!._source!;
}

/**
 * Update a row (can be a partial update)
 */
export async function updateOperation({
    id,
    data: { createdAt, ...rest }
}: {
    id: OperationRow['id'];
    data: SetRequired<Partial<Omit<OperationRow, 'id'>>, 'createdAt'>;
}): Promise<void> {
    await client.update({
        index: getOperationUpdateIndex(createdAt),
        id: id,
        retry_on_conflict: 3,
        refresh: isTest,
        body: {
            doc: {
                ...rest,
                updatedAt: new Date().toISOString()
            }
        }
    });
}

/**
 * Set an operation as currently running
 */
export async function setRunning(opts: Pick<OperationRow, 'id' | 'createdAt'>): Promise<void> {
    await updateOperation({ id: opts.id, data: { createdAt: opts.createdAt, state: 'running', startedAt: new Date().toISOString() } });
}

/**
 * Set an operation as success
 */
export async function setSuccess(opts: Pick<OperationRow, 'id' | 'createdAt'>): Promise<void> {
    await updateOperation({ id: opts.id, data: { createdAt: opts.createdAt, state: 'success', endedAt: new Date().toISOString() } });
}

/**
 * Set an operation as failed
 */
export async function setFailed(opts: Pick<OperationRow, 'id' | 'createdAt'>): Promise<void> {
    await updateOperation({ id: opts.id, data: { createdAt: opts.createdAt, state: 'failed', endedAt: new Date().toISOString() } });
}

/**
 * Set an operation as failed
 */
export async function setCancelled(opts: Pick<OperationRow, 'id' | 'createdAt'>): Promise<void> {
    await updateOperation({ id: opts.id, data: { createdAt: opts.createdAt, state: 'cancelled', endedAt: new Date().toISOString() } });
}

/**
 * Set an operation as timeout
 */
export async function setTimeouted(opts: Pick<OperationRow, 'id' | 'createdAt'>): Promise<void> {
    await updateOperation({ id: opts.id, data: { createdAt: opts.createdAt, state: 'timeout', endedAt: new Date().toISOString() } });
}

/**
 * List filters
 */
export async function listFilters(opts: {
    accountId: number;
    environmentId: number;
    limit: number;
    category: SearchFiltersCategory;
    search?: string | undefined;
}): Promise<ListFilters> {
    const query: estypes.QueryDslQueryContainer = {
        bool: {
            must: [{ term: { accountId: opts.accountId } }, { term: { environmentId: opts.environmentId } }],
            should: []
        }
    };
    const must = query.bool!.must as estypes.QueryDslQueryContainer[];

    let aggField: string;
    let searchQuery: estypes.QueryDslQueryContainer | undefined;
    if (opts.category === 'agentSession') {
        // A session is only recorded as the operation actor, and actor.id is a keyword so it aggregates as is
        // and has no analyzed sibling to phrase match on
        aggField = 'actor.id';
        must.push({ term: { 'actor.kind': 'session' } });
        searchQuery = opts.search ? { prefix: { [aggField]: { value: opts.search } } } : undefined;
    } else {
        const field = opts.category === 'integration' ? 'integrationName' : opts.category === 'connection' ? 'connectionName' : 'syncConfigName';
        aggField = `${field}.keyword`;
        searchQuery = opts.search ? { match_phrase_prefix: { [field]: { query: opts.search } } } : undefined;
    }

    if (searchQuery) {
        must.push(searchQuery);
    }

    const res = await client.search<
        never,
        {
            byName: estypes.AggregationsTermsAggregateBase<{ key: string; doc_count: number }>;
        }
    >({
        index: indexOperations.index,
        size: 0,
        track_total_hits: true,
        aggs: { byName: { terms: { field: aggField, size: opts.limit } } },
        query
    });
    const agg = res.aggregations!['byName'];

    return {
        items: agg.buckets as any
    };
}

async function updateOperationsByQuery(params: { wait?: boolean; query: estypes.QueryDslQueryContainer; script: { source: string } }): Promise<void> {
    const wait = params.wait === true;
    await client.updateByQuery({
        index: indexOperations.index,
        wait_for_completion: wait,
        refresh: wait,
        query: params.query,
        script: params.script
    });
}

export async function setCancelledForAuth(opts: { wait?: boolean } = {}): Promise<void> {
    await updateOperationsByQuery({
        ...(opts.wait !== undefined ? { wait: opts.wait } : {}),
        query: {
            bool: {
                filter: [
                    { range: { expiresAt: { lt: 'now' } } },
                    { term: { 'operation.type': 'auth' } },
                    { term: { 'operation.action': 'create_connection' } },
                    {
                        bool: {
                            should: [{ term: { state: 'waiting' } }, { term: { state: 'running' } }]
                        }
                    }
                ],
                should: []
            }
        },
        script: {
            source: "ctx._source.state = 'cancelled'"
        }
    });
}

export async function setTimeoutForAll(opts: { wait?: boolean } = {}): Promise<void> {
    await updateOperationsByQuery({
        ...(opts.wait !== undefined ? { wait: opts.wait } : {}),
        query: {
            bool: {
                filter: [
                    { range: { expiresAt: { lt: 'now' } } },
                    {
                        bool: {
                            should: [{ term: { state: 'waiting' } }, { term: { state: 'running' } }]
                        }
                    }
                ],
                should: []
            }
        },
        script: {
            source: "ctx._source.state = 'timeout'"
        }
    });
}
