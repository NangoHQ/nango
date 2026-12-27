import type { ApiPublicAllAuthCredentials, OAuth1Token } from '../../auth/api.js';
import type { GetPublicConnection } from '../../connection/api/get.js';
import type { GetPublicIntegration } from '../../integration/api.js';
import type { RawModel } from './data.js';
import type { HttpResponse, ProxyConfiguration, UncontrolledFetchOptions } from './http.js';

// Present for connection-bound runs: the single connection the run executes against.
export interface ConnectionCapability {
    getConnection(): Promise<GetPublicConnection['Success']>;
    getToken(): Promise<string | OAuth1Token | ApiPublicAllAuthCredentials>;
    getIntegration(queries?: GetPublicIntegration['Querystring']): Promise<GetPublicIntegration['Success']['data']>;
    getVariant(): string;
}

/**
 * Present for connection-less runs instead of `getConnection`.
 * Resolves the connection(s) an incoming event targets before fanning out work to them.
 */
export interface ConnectionSearchCapability {
    // TODO: add searchConnections to the sdk
    searchConnections(filter: unknown): Promise<GetPublicConnection['Success'][]>;
}

/**
 * Present when `requires.outbound` is not `false`:
 * - outbound http via proxy
 * - or direct fetch via `uncontrolledFetch`.
 */
export interface ProxyCapability {
    proxy<T = unknown>(config: ProxyConfiguration): Promise<HttpResponse<T>>;
    get<T = unknown>(config: Omit<ProxyConfiguration, 'method'>): Promise<HttpResponse<T>>;
    post<T = unknown>(config: Omit<ProxyConfiguration, 'method'>): Promise<HttpResponse<T>>;
    put<T = unknown>(config: Omit<ProxyConfiguration, 'method'>): Promise<HttpResponse<T>>;
    patch<T = unknown>(config: Omit<ProxyConfiguration, 'method'>): Promise<HttpResponse<T>>;
    delete<T = unknown>(config: Omit<ProxyConfiguration, 'method'>): Promise<HttpResponse<T>>;
    paginate<T = unknown>(config: ProxyConfiguration): AsyncGenerator<T[]>;
    uncontrolledFetch(options: UncontrolledFetchOptions): Promise<Response>;
}

// Present when `data.models` is declared.
export interface RecordCapability<TRecords extends Record<string, RawModel>> {
    batchSave<K extends keyof TRecords>(records: TRecords[K][], model: K): Promise<void>;
    batchUpdate<K extends keyof TRecords>(records: TRecords[K][], model: K): Promise<void>;
    batchDelete<K extends keyof TRecords>(records: TRecords[K][], model: K): Promise<void>;
    setMergingStrategy(merging: { strategy: 'ignore_if_modified_after' | 'override' }, model: keyof TRecords): Promise<void>;
    trackDeletesStart(model: keyof TRecords): Promise<void>;
    trackDeletesEnd(model: keyof TRecords): Promise<void>;
}

// Present when `data.checkpoint` is declared.
export interface CheckpointCapability<TValue> {
    getCheckpoint(): Promise<TValue | undefined>;
    saveCheckpoint(checkpoint: TValue): Promise<void>;
    clearCheckpoint(): Promise<void>;
}

// Present when `data.metadata` is declared.
export interface MetadataCapability<TValue> {
    getMetadata(): Promise<TValue>;
    setMetadata(metadata: TValue): Promise<void>;
    updateMetadata(metadata: Partial<TValue>): Promise<void>;
}
