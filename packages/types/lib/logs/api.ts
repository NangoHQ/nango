/* eslint-disable @typescript-eslint/no-redundant-type-constituents */
import type { ApiEndpoint } from '../api.js';
import type { PickFromUnion } from '../utils.js';
import type { LogLevel, MessageRow, OperationList, OperationRow, OperationState } from './messages.js';

type Concat<T extends OperationList> = T extends { action: string } ? `${T['type']}:${T['action']}` : never;
export type ConcatOperationList = Concat<OperationList>;
export type ConcatOperationListWithGroup = OperationList['type'] | ConcatOperationList;

export type SearchOperations = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'POST';
    Path: '/api/v1/logs/operations';
    Querystring: { env: string };
    Body: {
        search?: string | undefined;
        limit?: number;
        states?: SearchOperationsState[];
        types?: SearchOperationsType[];
        integrations?: SearchOperationsIntegration[] | undefined;
        connections?: SearchOperationsConnection[] | undefined;
        syncs?: SearchOperationsSync[] | undefined;
        agentSessions?: SearchOperationsAgentSession[] | undefined;
        period?: SearchPeriod | undefined;
        ids?: string[] | undefined;
        cursor?: string | null | undefined;
    };
    Success: {
        data: OperationRow[];
        pagination: { total: number; cursor: string | null };
    };
}>;
export type SearchOperationsState = 'all' | OperationState;
export type SearchOperationsType = 'all' | ConcatOperationListWithGroup;
export type SearchOperationsIntegration = 'all' | string;
export type SearchOperationsConnection = 'all' | string;
export type SearchOperationsSync = 'all' | string;
export type SearchOperationsAgentSession = 'all' | string;
export interface SearchPeriod {
    from: string;
    to: string;
}
export type SearchOperationsData = SearchOperations['Success']['data'][0];

export type GetOperation = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'GET';
    Path: `/api/v1/logs/operations/:operationId`;
    Querystring: { env: string };
    Params: { operationId: string };
    Success: {
        data: OperationRow;
    };
}>;

export type SearchMessages = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'POST';
    Path: '/api/v1/logs/messages';
    Querystring: { env: string };
    Body: {
        operationId: string;
        limit?: number;
        states?: SearchOperationsState[];
        levels?: LogLevel[] | undefined;
        search?: string | undefined;
        cursorBefore?: string | null | undefined;
        cursorAfter?: string | null | undefined;
        period?: SearchPeriod | undefined;
        order?: 'asc' | 'desc' | undefined;
    };
    Success: {
        data: MessageRow[];
        pagination: { total: number; cursorBefore: string | null; cursorAfter: string | null };
        // Ignores `levels` but follows every other filter. Omitted on pages that go back in time.
        levelCounts?: Record<LogLevel, number> | undefined;
    };
}>;
export type SearchMessagesData = SearchMessages['Success']['data'][0];

export type SearchFilters = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'POST';
    Path: '/api/v1/logs/filters';
    Querystring: { env: string };
    Body: { category: SearchFiltersCategory; search?: string | undefined };
    Success: {
        data: { key: string; doc_count: number }[];
    };
}>;
export type SearchFiltersCategory = 'integration' | 'syncConfig' | 'connection' | 'agentSession';
export type SearchFiltersData = SearchMessages['Success']['data'][0];

export type PostInsights = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'non-auditable' };
    Method: 'POST';
    Path: '/api/v1/logs/insights';
    Querystring: { env: string };
    Body: {
        type: PickFromUnion<
            ConcatOperationListWithGroup,
            'action' | 'tool' | 'sync:run' | 'proxy' | 'webhook:incoming' | 'webhook:forward' | 'auth:create_connection'
        >;
    };
    Success: {
        data: {
            histogram: InsightsHistogramEntry[];
        };
    };
}>;
export interface InsightsHistogramEntry {
    key: string;
    total: number;
    success: number;
    failed: number;
    timeout: number;
    cancelled: number;
    running: number;
    waiting: number;
}
