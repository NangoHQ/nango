import { isAxiosError } from 'axios';
import chalk from 'chalk';

import { Nango } from '@nangohq/node';
import { BASE_VARIANT, NangoActionBase, NangoSyncBase } from '@nangohq/runner-sdk';
import { InvalidRecordSDKError } from '@nangohq/runner-sdk/errors';
import { executeUncontrolledFetch } from '@nangohq/runner-sdk/host';

import { getCliTlsProps } from '../tls.js';

import type { DryRunService } from './dryrun.service.js';
import type { AdminAxiosProps, ListRecordsRequestConfig, NangoProps as NodeNangoProps } from '@nangohq/node';
import type { ProxyConfiguration, UncontrolledFetchOptions, ZodCheckpoint } from '@nangohq/runner-sdk';
import type { Checkpoint, FunctionCapabilities, GetPublicConnection, Metadata, NangoProps, NangoRecord, UserLogParameters } from '@nangohq/types';
import type { AxiosError, AxiosResponse } from 'axios';

const logLevelToLogger = {
    info: 'info',
    debug: 'debug',
    error: 'error',
    warn: 'warn',
    http: 'info',
    verbose: 'debug',
    silly: 'debug'
} as const;
const logLevelToColor = {
    info: 'white',
    debug: 'gray',
    error: 'red',
    warn: 'yellow'
} as const;

// The /proxy API rejects more retries than this, while deployed functions may ask for more
const MAX_PROXY_API_RETRIES = 5;

function showLoggerLevelWarning() {
    // only show it once
    let called = false;
    return () => {
        if (!called) {
            called = true;
            console.log(
                chalk.yellow(
                    'Note: In Nango Cloud, only logs with level "warn" or "error" will be shown by default. Learn more: https://nango.dev/docs/reference/functions/functions-sdk#logging'
                )
            );
        }
    };
}

export class NangoActionCLI extends NangoActionBase<never, ZodCheckpoint> {
    nango: Nango;
    dryRunService: DryRunService;
    dryRun = true;
    stubbedCheckpoint?: Checkpoint | undefined = undefined;

    constructor(props: NangoProps, cliProps: { dryRunService: DryRunService; stubbedCheckpoint?: Checkpoint | undefined }) {
        super(props);

        this.dryRunService = cliProps.dryRunService;
        if (cliProps.stubbedCheckpoint) {
            this.stubbedCheckpoint = cliProps.stubbedCheckpoint;
        }

        this.nango = new Nango(dryRunProps(props, { isSync: false }), getAxiosSettings(props));
    }

    public override async proxy<T = any>(config: ProxyConfiguration): Promise<AxiosResponse<T>> {
        if (!config.method) {
            config.method = 'GET';
        }
        if (config.retries && config.retries > MAX_PROXY_API_RETRIES) {
            config.retries = MAX_PROXY_API_RETRIES;
        }

        const res = await this.nango.proxy(config);
        if (isAxiosError(res)) {
            throw res;
        }
        return res;
    }

    public override uncontrolledFetch(options: UncontrolledFetchOptions): Promise<Response> {
        return executeUncontrolledFetch(options, {
            onBytes: () => {},
            ErrorClass: this.scriptType === 'function' ? this.Error : this.ActionError
        });
    }

    public override log(...args: [...any]): void {
        if (args.length === 0) {
            return;
        }

        this.showLoggerLevelWarning();

        const lastArg = args[args.length - 1];
        const isUserDefinedLevel = (object: UserLogParameters): boolean => {
            return lastArg && typeof lastArg === 'object' && 'level' in object;
        };
        const userDefinedLevel: UserLogParameters | undefined = isUserDefinedLevel(lastArg) ? lastArg : undefined;

        if (userDefinedLevel) {
            args.pop();
        }

        const level = userDefinedLevel?.level ?? 'info';

        const logLevel = logLevelToLogger[level] ?? 'info';

        if (!this.shouldLog(logLevel)) {
            return;
        }

        if (args.length > 1 && 'type' in args[1] && args[1].type === 'http') {
            console[logLevel](args[0], { status: args[1]?.response?.code || 'xxx' });
        } else {
            console[logLevel](chalk[logLevelToColor[logLevel]](...args));
        }
    }

    public async triggerSync(
        _providerConfigKey: string,
        connectionId: string,
        sync: string | { name: string; variant: string },
        _syncMode?: unknown
    ): Promise<void | string> {
        const syncArgs = typeof sync === 'string' ? { sync } : { sync: sync.name, variant: sync.variant };
        const res = await this.dryRunService.run({
            ...syncArgs,
            connectionId,
            autoConfirm: true,
            debug: false,
            interactive: false,
            dependencyUpdate: true
        });
        if (res.isErr()) {
            throw res.error;
        }

        return res.value;
    }

    public startSync(_providerConfigKey: string, _syncs: (string | { name: string; variant: string })[], _connectionId?: string): Promise<void> {
        this.log(`This has no effect but on a remote Nango instance would start a schedule`);
        return Promise.resolve();
    }

    // eslint-disable-next-line @typescript-eslint/require-await
    public override async tryAcquireLock(_props: { key: string; ttlMs: number }): Promise<boolean> {
        // Not applicable to CLI
        return true;
    }

    // eslint-disable-next-line @typescript-eslint/require-await
    public override async releaseLock(_props: { key: string }): Promise<boolean> {
        // Not applicable to CLI
        return true;
    }

    public override async releaseAllLocks(): Promise<void> {
        // Not applicable to CLI
    }

    // eslint-disable-next-line @typescript-eslint/require-await
    public override async getCheckpoint(): Promise<Checkpoint | null> {
        return this.stubbedCheckpoint || null;
    }

    // eslint-disable-next-line @typescript-eslint/require-await
    public override async saveCheckpoint(checkpoint: Checkpoint): Promise<void> {
        this.stubbedCheckpoint = checkpoint;
    }

    // eslint-disable-next-line @typescript-eslint/require-await
    public override async clearCheckpoint(): Promise<void> {
        this.stubbedCheckpoint = undefined;
    }

    protected showLoggerLevelWarning = showLoggerLevelWarning();
}

export class NangoSyncCLI extends NangoSyncBase<never, never, ZodCheckpoint> {
    nango: Nango;
    dryRunService: DryRunService;
    dryRun = true;

    logMessages: { counts: { updated: number; added: number; deleted: number }; messages: unknown[] } = {
        counts: { updated: 0, added: 0, deleted: 0 },
        messages: []
    };

    rawSaveOutput = new Map<string, unknown[]>();
    rawDeleteOutput = new Map<string, unknown[]>();
    stubbedMetadata?: Metadata | undefined = undefined;
    stubbedCheckpoint?: Checkpoint | undefined = undefined;

    constructor(
        props: NangoProps,
        cliProps: { stubbedMetadata?: Metadata | undefined; stubbedCheckpoint?: Checkpoint | undefined; dryRunService: DryRunService }
    ) {
        super(props);

        if (cliProps.stubbedMetadata) {
            this.stubbedMetadata = cliProps.stubbedMetadata;
        }
        if (cliProps.stubbedCheckpoint) {
            this.stubbedCheckpoint = cliProps.stubbedCheckpoint;
        }

        this.dryRunService = cliProps.dryRunService;

        this.nango = new Nango(dryRunProps(props, { isSync: true }), getAxiosSettings(props));
    }

    // Can't double extends
    proxy = NangoActionCLI['prototype']['proxy'];
    log = NangoActionCLI['prototype']['log'];
    triggerSync = NangoActionCLI['prototype']['triggerSync'];
    startSync = NangoActionCLI['prototype']['startSync'];
    tryAcquireLock = NangoActionCLI['prototype']['tryAcquireLock'];
    releaseLock = NangoActionCLI['prototype']['releaseLock'];
    releaseAllLocks = NangoActionCLI['prototype']['releaseAllLocks'];
    uncontrolledFetch = NangoActionCLI['prototype']['uncontrolledFetch'];

    protected showLoggerLevelWarning = showLoggerLevelWarning();

    // eslint-disable-next-line @typescript-eslint/require-await
    public override async getCheckpoint(): Promise<Checkpoint | null> {
        return this.stubbedCheckpoint || null;
    }

    // eslint-disable-next-line @typescript-eslint/require-await
    public override async saveCheckpoint(checkpoint: Checkpoint): Promise<void> {
        this.stubbedCheckpoint = checkpoint;
    }

    // eslint-disable-next-line @typescript-eslint/require-await
    public override async clearCheckpoint(): Promise<void> {
        this.stubbedCheckpoint = undefined;
    }

    public batchSave<T extends object>(results: T[], model: string) {
        if (!results || results.length === 0) {
            console.info('batchSave received an empty array. No records to save.');
            return true;
        }

        // Deduplicate results first before removing metadata keeping order and last occurrence
        const seenIds = new Set<string | number>();
        const deduplicatedResults: (T & { id: string | number })[] = [];

        for (let i = results.length - 1; i >= 0; i--) {
            const record = results[i] as T & { id: string | number };
            if (!seenIds.has(record.id)) {
                seenIds.add(record.id);
                deduplicatedResults.unshift(record);
            } else {
                console.warn(`batchSave detected duplicate records for ID: ${record.id}. Keeping the last occurrence.`);
            }
        }

        const resultsWithoutMetadata = this.removeMetadata(deduplicatedResults);

        // Validate records
        const hasErrors = this.validateRecords(model, resultsWithoutMetadata);

        if (hasErrors.length > 0) {
            this.log('Invalid record payload. Use `--validation` option to see the details', { level: 'warn' });
            if (this.runnerFlags?.validateSyncRecords) {
                throw new InvalidRecordSDKError({ ...hasErrors[0], model });
            }
        }

        this.logMessages?.messages.push(
            `A batch save call would save the following data to the ${model} model${this.variant === BASE_VARIANT ? `` : ` (variant: ${this.variant})`}:`
        );
        for (const msg of resultsWithoutMetadata) {
            this.logMessages?.messages.push(msg);
        }
        if (this.logMessages && this.logMessages.counts) {
            this.logMessages.counts.added = Number(this.logMessages.counts.added) + deduplicatedResults.length;
        }
        const modelFullName = this.modelFullName(model);
        if (this.rawSaveOutput) {
            if (!this.rawSaveOutput.has(modelFullName)) {
                this.rawSaveOutput.set(modelFullName, []);
            }
            this.rawSaveOutput.get(modelFullName)?.push(...deduplicatedResults);
        }
        return true;
    }

    public batchDelete<T extends object>(results: T[], model: string) {
        if (!results || results.length === 0) {
            console.info('batchDelete received an empty array. No records to delete.');
            return true;
        }

        const resultsWithoutMetadata = this.removeMetadata(results);

        this.logMessages?.messages.push(`A batch delete call would delete the following data:`);
        for (const msg of resultsWithoutMetadata) {
            this.logMessages?.messages.push(msg);
        }
        if (this.logMessages && this.logMessages.counts) {
            this.logMessages.counts.deleted = Number(this.logMessages.counts.deleted) + results.length;
        }
        const modelFullName = this.modelFullName(model);
        if (this.rawDeleteOutput) {
            if (!this.rawDeleteOutput.has(modelFullName)) {
                this.rawDeleteOutput.set(modelFullName, []);
            }
            this.rawDeleteOutput.get(modelFullName)?.push(...results);
        }
        return true;
    }

    public batchUpdate<T extends object>(results: T[], model: string) {
        if (!results || results.length === 0) {
            console.info('batchUpdate received an empty array. No records to update.');
            return true;
        }

        const resultsWithoutMetadata = this.removeMetadata(results);

        this.logMessages?.messages.push(
            `A batch update call would save the following data to the ${model} model${this.variant === BASE_VARIANT ? `` : ` (variant: ${this.variant})`}:`
        );
        for (const msg of resultsWithoutMetadata) {
            this.logMessages?.messages.push(msg);
        }
        if (this.logMessages && this.logMessages.counts) {
            this.logMessages.counts.updated = Number(this.logMessages.counts.updated) + results.length;
        }
        return true;
    }

    public override getMetadata<TMetadata = Metadata>(): Promise<TMetadata> {
        if (this.stubbedMetadata) {
            return Promise.resolve(this.stubbedMetadata as TMetadata);
        }

        return super.getMetadata<TMetadata>();
    }

    public override async getConnection(
        providerConfigKeyOverride?: string,
        connectionIdOverride?: string,
        options?: { refreshToken?: boolean; refreshGithubAppJwtToken?: boolean; forceRefresh?: boolean }
    ): Promise<GetPublicConnection['Success']> {
        const fetchedConnection = await super.getConnection(providerConfigKeyOverride, connectionIdOverride, options);
        if (this.stubbedMetadata) {
            return { ...fetchedConnection, metadata: this.stubbedMetadata };
        }

        return fetchedConnection;
    }

    public override async getRecordsByIds<K = string | number, T = any>(ids: K[], model: string): Promise<Map<K, T>> {
        const objects = new Map<K, T>();

        if (ids.length === 0) {
            return objects;
        }

        const externalIds = ids.map((id) => String(id).replaceAll('\x00', ''));
        const externalIdMap = new Map<string, K>(ids.map((id) => [String(id), id]));

        let cursor: string | null = null;
        for (let i = 0; i < ids.length; i += 100) {
            const batchIds = externalIds.slice(i, i + 100);

            const props: ListRecordsRequestConfig = {
                providerConfigKey: this.providerConfigKey,
                connectionId: this.connectionId,
                model: this.modelFullName(model),
                ids: batchIds
            };
            if (cursor) {
                props.cursor = cursor;
            }

            const response = await this.nango.listRecords<any>(props);

            const batchRecords = response.records;
            cursor = response.next_cursor;

            for (const record of batchRecords) {
                const stringId = String(record.id);
                const realId = externalIdMap.get(stringId);
                if (realId !== undefined) {
                    objects.set(realId, record as T);
                }
            }
        }

        return objects;
    }

    public override async *listRecords<T extends Record<string, any> = Record<string, any>>(
        model: string,
        options?: {
            cursor?: string;
        }
    ): AsyncGenerator<NangoRecord<T>> {
        let cursor: string | null | undefined = options?.cursor;
        do {
            const props: ListRecordsRequestConfig = {
                providerConfigKey: this.providerConfigKey,
                connectionId: this.connectionId,
                model: this.modelFullName(model),
                cursor: cursor ?? null
            };

            const { records, next_cursor } = await this.nango.listRecords<T>(props);

            for (const record of records) {
                yield record;
            }

            cursor = next_cursor;
        } while (cursor);
    }

    public override async setMergingStrategy(_merging: { strategy: 'ignore_if_modified_after' | 'override' }, _model: string) {
        // Not applicable to CLI
        return Promise.resolve();
    }

    public override async deleteRecordsFromPreviousExecutions(_model: string): Promise<{ deletedKeys: string[] }> {
        this.log(
            `This has no effect locally. On a remote Nango instance, it would mark as deleted any records that were not saved during this sync execution.`
        );
        return Promise.resolve({ deletedKeys: [] });
    }

    public override async trackDeletesStart(model: string): Promise<void> {
        this.log(`This has no effect locally, but on a remote Nango instance it marks the start of deletion tracking for model '${model}'.`);
        return Promise.resolve();
    }

    public override async trackDeletesEnd(_model: string): Promise<{ deletedKeys: string[] }> {
        this.log(`This has no effect locally. On a remote Nango instance, it would mark as deleted any records that were not saved since trackDeletesStart.`);
        return Promise.resolve({ deletedKeys: [] });
    }
}

export function createFunctionCLI({
    nango,
    capabilities,
    requiresConnection,
    stubbedMetadata
}: {
    nango: NangoActionCLI | NangoSyncCLI;
    capabilities: FunctionCapabilities;
    requiresConnection: boolean;
    stubbedMetadata?: Metadata | undefined;
}): Record<string, unknown> {
    let metadata = stubbedMetadata;
    const sdk: Record<string, unknown> = {
        Error: nango.Error,
        log: (message: string, options?: unknown) => {
            if (options === undefined) {
                nango.log(message);
            } else {
                nango.log(message, options);
            }
            return Promise.resolve();
        },
        setLogger: nango.setLogger.bind(nango),
        getEnvironmentVariables: nango.getEnvironmentVariables.bind(nango)
    };

    if (requiresConnection) {
        Object.assign(sdk, {
            getConnection: async () => {
                const connection = await nango.getConnection();
                return metadata !== undefined ? { ...connection, metadata } : connection;
            },
            getToken: () => nango.getToken(),
            getIntegration: (queries?: Parameters<typeof nango.getIntegration>[0]) => nango.getIntegration(queries),
            getVariant: () => nango.getVariant()
        });
    } else {
        sdk['searchConnections'] = () => Promise.reject(new Error('nango.searchConnections is not supported in CLI dry runs yet'));
    }

    if (capabilities.usesOutbound) {
        Object.assign(sdk, {
            proxy: nango.proxy.bind(nango),
            get: nango.get.bind(nango),
            post: nango.post.bind(nango),
            put: nango.put.bind(nango),
            patch: nango.patch.bind(nango),
            delete: nango.delete.bind(nango),
            paginate: nango.paginate.bind(nango),
            uncontrolledFetch: nango.uncontrolledFetch.bind(nango)
        });
    }

    if (capabilities.usesRecords) {
        if (!(nango instanceof NangoSyncCLI)) {
            throw new Error('Record functions require the sync CLI SDK');
        }
        Object.assign(sdk, {
            batchSave: (records: object[], model: string) => {
                nango.batchSave(records, model);
                return Promise.resolve();
            },
            batchUpdate: (records: object[], model: string) => {
                nango.batchUpdate(records, model);
                return Promise.resolve();
            },
            batchDelete: (records: object[], model: string) => {
                nango.batchDelete(records, model);
                return Promise.resolve();
            },
            setMergingStrategy: nango.setMergingStrategy.bind(nango),
            trackDeletesStart: nango.trackDeletesStart.bind(nango),
            trackDeletesEnd: async (model: string) => {
                await nango.trackDeletesEnd(model);
            }
        });
    }

    if (capabilities.usesCheckpoints) {
        Object.assign(sdk, {
            getCheckpoint: async () => (await nango.getCheckpoint()) ?? undefined,
            saveCheckpoint: (checkpoint: Checkpoint) => nango.saveCheckpoint(checkpoint),
            clearCheckpoint: () => nango.clearCheckpoint()
        });
    }

    if (capabilities.usesMetadata) {
        Object.assign(sdk, {
            getMetadata: async () => metadata ?? (await nango.getMetadata()),
            setMetadata: (value: Metadata) => {
                metadata = value;
                return Promise.resolve();
            },
            updateMetadata: async (value: Partial<Metadata>) => {
                metadata = { ...(metadata ?? (await nango.getMetadata())), ...value };
            }
        });
    }

    if (capabilities.usesInvoke) {
        sdk['invoke'] = () => Promise.reject(new Error('nango.invoke is not supported in CLI dry runs yet'));
    }

    return sdk;
}

/** Dry-run client. CLI props carry a secret and never a task token. */
export function dryRunProps(props: NangoProps, opts: { isSync: boolean }): NodeNangoProps {
    if (!props.secretKey) {
        throw new Error('CLI dry run requires a secretKey');
    }
    return {
        ...(props.host ? { host: props.host } : {}),
        connectionId: props.connectionId,
        providerConfigKey: props.providerConfigKey,
        ...(props.activityLogId ? { activityLogId: props.activityLogId } : {}),
        isSync: opts.isSync,
        dryRun: true as const,
        secretKey: props.secretKey
    };
}

function getAxiosSettings(props: NangoProps) {
    const axiosSettings: AdminAxiosProps = {
        userAgent: 'sdk',
        ...getCliTlsProps()
    };

    if (props.axios?.response) {
        axiosSettings.interceptors = {
            response: {
                onFulfilled: props.axios.response.onFulfilled,
                onRejected: props.axios.response.onRejected
            }
        };
    } else {
        axiosSettings.interceptors = {
            response: {
                onFulfilled: (res) => {
                    logAPICall(res);
                    return res;
                },
                onRejected: (err) => {
                    logAPICall(err as AxiosError);
                    return err;
                }
            }
        };
    }

    return axiosSettings;
}

function logAPICall(res: AxiosResponse | AxiosError): void {
    const method = res.config?.method?.toLocaleUpperCase(); // axios put it in lowercase
    if (isAxiosError(res)) {
        console.log(chalk.blue('http'), `[${chalk[res.status || 999 >= 400 ? 'red' : 'green'](res.status || 'xxx')}] ${method} ${res.config?.url}`);
        return;
    }

    console.log(chalk.blue('http'), `[${chalk[res.status >= 400 ? 'red' : 'green'](res.status)}] ${method} ${res.config.url}`);
}
