import { createPrivateKey } from 'crypto';

import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import ms from 'ms';
import { v4 as uuidv4 } from 'uuid';

import db, { dbNamespace } from '@nangohq/database';
import { logContextGetter } from '@nangohq/logs';
import { getProvider } from '@nangohq/providers';
import { axiosInstance as axios, Err, getLogger, Ok, stringifyError } from '@nangohq/utils';

import * as assertionClient from '../auth/assertion.js';
import * as awsSigV4Client from '../auth/aws-sigv4.js';
import * as billClient from '../auth/bill.js';
import * as githubAppClient from '../auth/githubApp.js';
import * as jwtClient from '../auth/jwt.js';
import * as signatureClient from '../auth/signature.js';
import { refreshMcpGenericCredentials } from '../clients/mcpGeneric.client.js';
import { getFreshOAuth2Credentials } from '../clients/oauth2.client.js';
import providerClient from '../clients/provider.client.js';
import { getEncryptionManager } from '../utils/encryption.manager.js';
import { ConnectionCreationCappedError, NangoError } from '../utils/error.js';
import { loggedFetch } from '../utils/http.js';
import {
    extractStepNumber,
    extractValueByPath,
    formatPem,
    getStableInterpolationReplacers,
    getStepResponse,
    interpolateObject,
    interpolateObjectValues,
    interpolateString,
    makeUrl,
    parseTokenExpirationDate,
    stripCredential,
    stripStepResponse
} from '../utils/utils.js';
import configService from './config.service.js';
import {
    DEFAULT_INFINITE_EXPIRES_AT_MS,
    DEFAULT_OAUTHCC_EXPIRES_AT_MS,
    getExpiresAtFromCredentials,
    jwtExpiresAt,
    MAX_CONSECUTIVE_DAYS_FAILED_REFRESH,
    REFRESH_MARGIN_MS
} from './connections/utils.js';
import * as functionLifecycle from './functions/lifecycle/index.js';
import {
    assertSafeOAuthUrl,
    buildUnverifiedHttpsAgent,
    findOutboundUrlError,
    getOAuthAxiosRequestConfig,
    getOAuthOutboundUrlPolicy,
    getOAuthRedirectPolicy,
    getOAuthSafeUndiciDispatcher
} from './proxy/outbound-policy.js';
import syncManager from './sync/manager.service.js';

import type { Orchestrator } from '../clients/orchestrator.js';
import type { ServiceResponse } from '../models/Generic.js';
import type { Config as ProviderConfig } from '../models/index.js';
import type { AuthCredentialsError } from '../utils/error.js';
import type { refreshOrTestCredentials } from './connections/credentials/refresh.js';
import type { SlackService } from './notification/slack.service.js';
import type { Knex } from '@nangohq/database';
import type { LogContext, LogContextStateless } from '@nangohq/logs';
import type {
    AllAuthCredentials,
    ApiKeyCredentials,
    AppCredentials,
    AuthModeType,
    AwsSigV4Credentials,
    BasicApiCredentials,
    BillCredentials,
    CombinedOauth2AppCredentials,
    ConnectionConfig,
    ConnectionInternal,
    ConnectionUpsertResponse,
    DBConnection,
    DBConnectionAsJSONRow,
    DBConnectionDecrypted,
    DBEndUser,
    DBEnvironment,
    DBTeam,
    EnvironmentWithoutSecrets,
    JwtCredentials,
    MaybePromise,
    Metadata,
    OAuth1Credentials,
    OAuth2ClientCredentials,
    OAuth2Credentials,
    Provider,
    ProviderBill,
    ProviderCustom,
    ProviderGithubApp,
    ProviderJwt,
    ProviderOAuth2,
    ProviderSignature,
    ProviderTwoStep,
    SharedCredentials,
    SignatureCredentials,
    Tags,
    TbaCredentials,
    TwoStepCredentials
} from '@nangohq/types';
import type { Result } from '@nangohq/utils';
import type https from 'node:https';
import type { Agent } from 'undici';

const logger = getLogger('Connection');

export interface ConnectionMatchCandidate {
    id: number;
    connection_id: string;
    config_id: number;
    tags: Tags;
}

export interface ConnectionIntegrationMatchRow {
    integration_id: string;
    provider: string;
    match_count: number;
    candidates: ConnectionMatchCandidate[];
}

export interface ConnectionMatch {
    integration_id: string;
    provider: string;
    candidate: ConnectionMatchCandidate;
}
const ACTIVE_LOG_TABLE = dbNamespace + 'active_logs';
const CONNECTION_COLUMNS_WITHOUT_CREDENTIALS = [
    '_nango_connections.id',
    '_nango_connections.config_id',
    '_nango_connections.end_user_id',
    '_nango_connections.tags',
    '_nango_connections.provider_config_key',
    '_nango_connections.connection_id',
    '_nango_connections.connection_config',
    '_nango_connections.webhook_url_override',
    '_nango_connections.environment_id',
    '_nango_connections.metadata',
    '_nango_connections.credentials_iv',
    '_nango_connections.credentials_tag',
    '_nango_connections.last_fetched_at',
    '_nango_connections.credentials_expires_at',
    '_nango_connections.last_refresh_failure',
    '_nango_connections.last_refresh_success',
    '_nango_connections.refresh_attempts',
    '_nango_connections.refresh_exhausted',
    '_nango_connections.created_at',
    '_nango_connections.updated_at',
    '_nango_connections.deleted',
    '_nango_connections.deleted_at'
] as const;

type KeyValuePairs = Record<string, string | boolean>;

type ConnectionWithoutCredentials = Omit<DBConnectionDecrypted, 'credentials'>;

interface ConnectionDetails<TConnection extends ConnectionWithoutCredentials> {
    connection: TConnection;
    endUser: DBEndUser | null;
    activeLogs: { type: string; log_id: string }[];
    provider: string;
}

export type ConnectionWithDetails = ConnectionDetails<DBConnectionDecrypted>;

type ConnectionDetailsWithoutCredentials = ConnectionDetails<ConnectionWithoutCredentials>;

export type GetConnectionErrorCode = 'unknown_provider_config' | 'not_found' | 'invalid_credentials' | 'get_failed';

export interface RetrievedConnection {
    connection: ConnectionWithoutCredentials;
    credentials?: AllAuthCredentials | undefined;
    endUser: ConnectionWithDetails['endUser'];
    activeLogs: ConnectionWithDetails['activeLogs'];
    provider: string;
}

export class GetConnectionError extends Error {
    public readonly code: GetConnectionErrorCode;
    public readonly status: number;
    public readonly payload: Record<string, unknown>;
    public readonly connection?: RetrievedConnection | undefined;

    constructor({
        code,
        message,
        status = 500,
        payload = {},
        connection,
        cause
    }: {
        code: GetConnectionErrorCode;
        message: string;
        status?: number;
        payload?: Record<string, unknown>;
        connection?: RetrievedConnection | undefined;
        cause?: unknown;
    }) {
        super(message, { cause });
        this.name = 'GetConnectionError';
        this.code = code;
        this.status = status;
        this.payload = payload;
        this.connection = connection;
    }
}

interface ConnectionServiceDependencies {
    configService: typeof configService;
    refreshOrTestCredentials: RefreshOrTestCredentials;
}

type RefreshOrTestCredentials = typeof refreshOrTestCredentials;
type RefreshHooks = Pick<Parameters<RefreshOrTestCredentials>[0], 'onRefreshFailed' | 'onRefreshSuccess'>;

const defaultRefreshOrTestCredentials: RefreshOrTestCredentials = async (props) => {
    const { refreshOrTestCredentials } = await import('./connections/credentials/refresh.js');
    return await refreshOrTestCredentials(props);
};

/** Runs in the transaction that creates the connection. The creation is rolled back when it throws. */
export type OnConnectionCreated = (trx: Knex, props: { connection: DBConnection }) => Promise<void>;

export class ConnectionService {
    constructor(private readonly dependencies?: ConnectionServiceDependencies) {}

    public generateConnectionId(): string {
        return uuidv4();
    }

    public async enforceCreationCap(environmentId: number, database: Knex = db.knex): Promise<void> {
        const cappedPlan = await database
            .from({ target_environment: '_nango_environments' })
            .join({ plan: 'plans' }, 'plan.account_id', 'target_environment.account_id')
            .leftJoin({ account_environment: '_nango_environments' }, function () {
                this.on('account_environment.account_id', 'target_environment.account_id').andOn('account_environment.deleted', database.raw('false'));
            })
            .leftJoin({ connection: '_nango_connections' }, function () {
                this.on('connection.environment_id', 'account_environment.id').andOn('connection.deleted', database.raw('false'));
            })
            .select({
                limit: 'plan.connections_max'
            })
            .count<{ connectionCount: string; limit: number }>({ connectionCount: 'connection.id' })
            .where('target_environment.id', environmentId)
            .where('target_environment.deleted', false)
            .whereNotNull('plan.connections_max')
            .groupBy('plan.connections_max')
            .havingRaw('COUNT(connection.id) >= plan.connections_max')
            .first();

        if (!cappedPlan) {
            return;
        }

        this.logCreationCapReached({ connectionCount: Number(cappedPlan.connectionCount), limit: cappedPlan.limit });
        throw new ConnectionCreationCappedError();
    }

    private async findExistingConnectionOrLockCreation(
        trx: Knex.Transaction,
        params: { connectionId: string; providerConfigKey: string; environmentId: number }
    ): Promise<DBConnection | null> {
        const existing = await this.checkIfConnectionExists(trx, params);
        if (existing) {
            return existing;
        }

        await trx
            .from({ account: '_nango_accounts' })
            .join({ environment: '_nango_environments' }, 'environment.account_id', 'account.id')
            .join({ plan: 'plans' }, 'plan.account_id', 'account.id')
            .select('account.id')
            .where('environment.id', params.environmentId)
            .whereNotNull('plan.connections_max')
            .forNoKeyUpdate('account')
            .first();

        return await this.checkIfConnectionExists(trx, params);
    }

    private logCreationCapReached({ connectionCount, limit }: { connectionCount: number; limit: number }): void {
        logger.info(
            'You reached the maximum number of connections on your plan. Attempts to create new connections will be blocked. Upgrade your account, or delete some connections to add new ones.',
            { connectionCount, limit }
        );
    }

    public async upsertConnection({
        connectionId,
        providerConfigKey,
        parsedRawCredentials,
        connectionConfig,
        webhookUrlOverride,
        environmentId,
        metadata,
        tags,
        onCreated
    }: {
        connectionId: string;
        providerConfigKey: string;
        parsedRawCredentials: AllAuthCredentials;
        connectionConfig?: ConnectionConfig;
        webhookUrlOverride?: string | null | undefined;
        environmentId: number;
        metadata?: Metadata | null;
        tags?: Tags | undefined;
        onCreated?: OnConnectionCreated | undefined;
    }): Promise<ConnectionUpsertResponse[]> {
        const config_id = await configService.getIdByProviderConfigKey(environmentId, providerConfigKey);

        return await db.knex.transaction(async (trx) => {
            const storedConnection = await this.findExistingConnectionOrLockCreation(trx, { connectionId, providerConfigKey, environmentId });

            if (storedConnection) {
                const encryptedConnection = getEncryptionManager().encryptConnection({
                    ...storedConnection,
                    connection_id: connectionId,
                    provider_config_key: providerConfigKey,
                    credentials: parsedRawCredentials,
                    connection_config: connectionConfig || storedConnection.connection_config,
                    webhook_url_override: webhookUrlOverride !== undefined ? webhookUrlOverride : (storedConnection.webhook_url_override ?? null),
                    environment_id: environmentId,
                    config_id: config_id as number,
                    metadata: metadata || storedConnection.metadata || null,
                    credentials_expires_at: getExpiresAtFromCredentials(parsedRawCredentials),
                    last_refresh_success: new Date(),
                    last_refresh_failure: null,
                    refresh_attempts: null,
                    refresh_exhausted: false,
                    tags: tags ?? storedConnection.tags
                });

                const connection = await trx
                    .from<DBConnection>(`_nango_connections`)
                    .where({ id: storedConnection.id, deleted: false })
                    .update(encryptedConnection)
                    .returning('*');

                return [{ connection: connection[0]!, operation: 'override' }];
            }

            await this.enforceCreationCap(environmentId, trx);

            const { id, ...data } = getEncryptionManager().encryptConnection({
                connection_id: connectionId,
                provider_config_key: providerConfigKey,
                config_id: config_id as number,
                credentials: parsedRawCredentials,
                connection_config: connectionConfig || {},
                webhook_url_override: webhookUrlOverride ?? null,
                environment_id: environmentId,
                metadata: metadata || null,
                created_at: new Date(),
                updated_at: new Date(),
                id: -1,
                last_fetched_at: new Date(),
                credentials_expires_at: getExpiresAtFromCredentials(parsedRawCredentials),
                last_refresh_success: new Date(),
                last_refresh_failure: null,
                refresh_attempts: null,
                refresh_exhausted: false,
                deleted: false,
                deleted_at: null,
                tags: tags ?? {}
            });
            const connection = await trx.from<DBConnection>(`_nango_connections`).insert(data).returning('*');
            await onCreated?.(trx, { connection: connection[0]! });

            return [{ connection: connection[0]!, operation: 'creation' }];
        });
    }

    public async upsertAuthConnection({
        connectionId,
        providerConfigKey,
        credentials,
        connectionConfig,
        webhookUrlOverride,
        metadata,
        config,
        environment,
        tags,
        onCreated
    }: {
        connectionId: string;
        providerConfigKey: string;
        credentials:
            | TwoStepCredentials
            | TbaCredentials
            | JwtCredentials
            | ApiKeyCredentials
            | BasicApiCredentials
            | BillCredentials
            | SignatureCredentials
            | AwsSigV4Credentials;
        connectionConfig?: ConnectionConfig;
        webhookUrlOverride?: string | null | undefined;
        config: ProviderConfig;
        metadata?: Metadata | null | undefined;
        environment: DBEnvironment;
        tags?: Tags | undefined;
        onCreated?: OnConnectionCreated | undefined;
    }): Promise<ConnectionUpsertResponse[]> {
        return await db.knex.transaction(async (trx) => {
            const exists = await this.findExistingConnectionOrLockCreation(trx, {
                connectionId,
                providerConfigKey,
                environmentId: environment.id
            });

            if (!exists) {
                await this.enforceCreationCap(environment.id, trx);
            }

            const { id, ...encryptedConnection } = getEncryptionManager().encryptConnection({
                connection_id: connectionId,
                provider_config_key: providerConfigKey,
                config_id: config.id as number,
                credentials,
                connection_config: connectionConfig || {},
                webhook_url_override: webhookUrlOverride !== undefined ? webhookUrlOverride : (exists?.webhook_url_override ?? null),
                environment_id: environment.id,
                metadata: metadata || null,
                created_at: new Date(),
                updated_at: new Date(),
                id: -1,
                last_fetched_at: new Date(),
                credentials_expires_at: getExpiresAtFromCredentials(credentials),
                last_refresh_success: new Date(),
                last_refresh_failure: null,
                refresh_attempts: null,
                refresh_exhausted: false,
                deleted: false,
                deleted_at: null,
                tags: tags ?? exists?.tags ?? {}
            });

            const [upserted] = await trx
                .from<DBConnection>(`_nango_connections`)
                .insert(encryptedConnection)
                .onConflict(['connection_id', 'provider_config_key', 'environment_id', 'deleted_at'])
                .merge({
                    connection_id: encryptedConnection.connection_id,
                    provider_config_key: encryptedConnection.provider_config_key,
                    config_id: encryptedConnection.config_id,
                    credentials: encryptedConnection.credentials,
                    credentials_iv: encryptedConnection.credentials_iv,
                    credentials_tag: encryptedConnection.credentials_tag,
                    connection_config: encryptedConnection.connection_config,
                    webhook_url_override: encryptedConnection.webhook_url_override,
                    environment_id: encryptedConnection.environment_id,
                    ...(metadata !== undefined && { metadata: encryptedConnection.metadata }),
                    credentials_expires_at: encryptedConnection.credentials_expires_at,
                    last_refresh_success: encryptedConnection.last_refresh_success,
                    last_refresh_failure: encryptedConnection.last_refresh_failure,
                    refresh_attempts: encryptedConnection.refresh_attempts,
                    refresh_exhausted: encryptedConnection.refresh_exhausted,
                    updated_at: new Date(),
                    tags: encryptedConnection.tags
                })
                // xmax is 0 only on a row that this statement inserted. A concurrent request can have created it since the read above.
                .returning<(DBConnection & { inserted: boolean })[]>(['*', trx.raw('(xmax = 0) as inserted')]);
            const { inserted, ...connection } = upserted!;
            if (inserted) {
                await onCreated?.(trx, { connection });
            }

            return [{ connection, operation: inserted ? 'creation' : 'override' }];
        });
    }

    public async upsertUnauthConnection({
        connectionId,
        providerConfigKey,
        metadata,
        connectionConfig,
        webhookUrlOverride,
        environment,
        tags,
        onCreated
    }: {
        connectionId: string;
        providerConfigKey: string;
        metadata?: Metadata | null;
        connectionConfig?: ConnectionConfig;
        webhookUrlOverride?: string | null | undefined;
        environment: DBEnvironment;
        tags?: Tags | undefined;
        onCreated?: OnConnectionCreated | undefined;
    }): Promise<ConnectionUpsertResponse[]> {
        const config_id = await configService.getIdByProviderConfigKey(environment.id, providerConfigKey); // TODO remove that
        const expiresAt = getExpiresAtFromCredentials({});

        return await db.knex.transaction(async (trx) => {
            const storedConnection = await this.findExistingConnectionOrLockCreation(trx, {
                connectionId,
                providerConfigKey,
                environmentId: environment.id
            });

            if (storedConnection) {
                const connection = await trx
                    .from<DBConnection>(`_nango_connections`)
                    .where({ id: storedConnection.id, deleted: false })
                    .update({
                        connection_id: connectionId,
                        provider_config_key: providerConfigKey,
                        config_id: config_id as number,
                        updated_at: new Date(),
                        connection_config: connectionConfig || storedConnection.connection_config,
                        webhook_url_override: webhookUrlOverride !== undefined ? webhookUrlOverride : (storedConnection.webhook_url_override ?? null),
                        ...(metadata && { metadata }),
                        credentials_expires_at: expiresAt,
                        last_refresh_success: new Date(),
                        last_refresh_failure: null,
                        refresh_attempts: null,
                        refresh_exhausted: false,
                        tags: tags ?? storedConnection.tags
                    })
                    .returning('*');

                return [{ connection: connection[0]!, operation: 'override' }];
            }

            await this.enforceCreationCap(environment.id, trx);

            const connection = await trx
                .from<DBConnection>(`_nango_connections`)
                .insert({
                    connection_id: connectionId,
                    provider_config_key: providerConfigKey,
                    credentials: {},
                    connection_config: connectionConfig || {},
                    webhook_url_override: webhookUrlOverride ?? null,
                    metadata: metadata || {},
                    environment_id: environment.id,
                    config_id: config_id!,
                    credentials_expires_at: expiresAt,
                    last_refresh_success: new Date(),
                    last_refresh_failure: null,
                    refresh_attempts: null,
                    refresh_exhausted: false,
                    tags: tags ?? {}
                })
                .returning('*');
            await onCreated?.(trx, { connection: connection[0]! });

            return [{ connection: connection[0]!, operation: 'creation' }];
        });
    }

    public async importOAuthConnection({
        connectionId,
        providerConfigKey,
        environment,
        metadata = null,
        connectionConfig = {},
        webhookUrlOverride,
        parsedRawCredentials,
        connectionCreatedHook,
        onCreated,
        tags
    }: {
        connectionId: string;
        providerConfigKey: string;
        environment: DBEnvironment;
        metadata?: Metadata | null;
        connectionConfig?: ConnectionConfig;
        webhookUrlOverride?: string | null | undefined;
        parsedRawCredentials: OAuth2Credentials | OAuth1Credentials | OAuth2ClientCredentials;
        connectionCreatedHook: (res: ConnectionUpsertResponse) => MaybePromise<void>;
        onCreated?: OnConnectionCreated | undefined;
        tags?: Tags;
    }) {
        const [importedConnection] = await this.upsertConnection({
            connectionId,
            providerConfigKey,
            parsedRawCredentials,
            connectionConfig,
            webhookUrlOverride,
            environmentId: environment.id,
            metadata,
            tags,
            onCreated
        });

        if (importedConnection) {
            void connectionCreatedHook(importedConnection);
        }

        return [importedConnection];
    }

    public async importApiAuthConnection({
        connectionId,
        providerConfigKey,
        metadata = null,
        environment,
        connectionConfig = {},
        webhookUrlOverride,
        credentials,
        connectionCreatedHook,
        onCreated,
        tags
    }: {
        connectionId: string;
        providerConfigKey: string;
        environment: DBEnvironment;
        metadata?: Metadata | null;
        connectionConfig?: ConnectionConfig;
        webhookUrlOverride?: string | null | undefined;
        credentials: BasicApiCredentials | ApiKeyCredentials;
        connectionCreatedHook: (res: ConnectionUpsertResponse) => MaybePromise<void>;
        onCreated?: OnConnectionCreated | undefined;
        tags?: Tags;
    }) {
        const config = await configService.getProviderConfig(providerConfigKey, environment.id);

        if (!config) {
            logger.error('Unknown provider');
            return [];
        }

        const [importedConnection] = await this.upsertAuthConnection({
            connectionId,
            providerConfigKey,
            credentials,
            connectionConfig,
            webhookUrlOverride,
            metadata,
            config,
            environment,
            tags,
            onCreated
        });

        if (importedConnection) {
            void connectionCreatedHook(importedConnection);
        }

        return [importedConnection];
    }

    public async getConnectionById(id: number): Promise<DBConnection | null> {
        const result = await db.knex.from<DBConnection>('_nango_connections').select<DBConnection>('*').where({ id: id, deleted: false }).first();

        return result || null;
    }

    public async connectionExistsForEnvironment(id: number, environmentId: number): Promise<boolean> {
        const result = await db.knex.from<DBConnection>('_nango_connections').select('id').where({ id, environment_id: environmentId, deleted: false }).first();

        return Boolean(result);
    }

    public async checkIfConnectionExists(
        db: Knex,
        { connectionId, providerConfigKey, environmentId }: { connectionId: string; providerConfigKey: string; environmentId: number }
    ): Promise<null | DBConnection> {
        const result = await db
            .select<DBConnection>('*')
            .from<DBConnection>('_nango_connections')
            .where({
                connection_id: connectionId,
                provider_config_key: providerConfigKey,
                environment_id: environmentId,
                deleted: false
            })
            .first();

        return result || null;
    }

    public async search(
        db: Knex,
        {
            environmentId,
            filter,
            limit
        }: { environmentId: number; filter: { connectionId?: string; integrationId?: string | undefined; provider?: string | undefined }; limit?: number }
    ): Promise<Result<DBConnection[]>> {
        try {
            const query = db.from<DBConnection>('_nango_connections').select('*').where({ environment_id: environmentId, deleted: false }).orderBy('id');
            if (filter.connectionId !== undefined) {
                query.where('connection_id', filter.connectionId);
            }
            if (filter.integrationId !== undefined) {
                query.where('provider_config_key', filter.integrationId);
            }
            if (filter.provider !== undefined) {
                query.whereExists(
                    db
                        .select(db.raw('1'))
                        .from('_nango_configs')
                        .whereRaw('_nango_configs.id = _nango_connections.config_id')
                        .whereRaw('_nango_configs.environment_id = _nango_connections.environment_id')
                        .where('_nango_configs.provider', filter.provider)
                        .where('_nango_configs.deleted', false)
                );
            }
            if (limit !== undefined) {
                query.limit(limit);
            }
            return Ok(await query);
        } catch (err) {
            return Err(new Error('failed_to_search_connections', { cause: err }));
        }
    }

    public async getConnection(connectionId: string, providerConfigKey: string, environment_id: number): Promise<ServiceResponse<DBConnectionDecrypted>> {
        const rawConnection = await db.knex
            .from(`_nango_connections`)
            .select<DBConnection[]>('*')
            .where({ connection_id: connectionId, provider_config_key: providerConfigKey, environment_id, deleted: false })
            .limit(1)
            .first();

        if (!rawConnection) {
            const error = new NangoError('unknown_connection', { connectionId, providerConfigKey });
            return { success: false, error, response: null };
        }

        const connection = getEncryptionManager().decryptConnection(rawConnection);

        // Parse the token expiration date.
        const credentials = connection.credentials;
        if (credentials.type && 'expires_at' in credentials) {
            const creds = credentials;
            creds.expires_at = creds.expires_at != null ? parseTokenExpirationDate(creds.expires_at) : undefined;
            connection.credentials = creds;
        }

        return { success: true, error: null, response: connection };
    }

    public async getConnectionWithDetails(params: {
        connectionId: string;
        providerConfigKey: string;
        environmentId: number;
        includeCredentials: false;
        connection?: never;
    }): Promise<Result<ConnectionDetailsWithoutCredentials, NangoError>>;
    public async getConnectionWithDetails(params: {
        connectionId: string;
        providerConfigKey: string;
        environmentId: number;
        includeCredentials?: true;
        connection?: DBConnectionDecrypted;
    }): Promise<Result<ConnectionWithDetails, NangoError>>;
    public async getConnectionWithDetails({
        connectionId,
        providerConfigKey,
        environmentId,
        connection,
        includeCredentials = true
    }: {
        connectionId: string;
        providerConfigKey: string;
        environmentId: number;
        connection?: DBConnectionDecrypted;
        includeCredentials?: boolean;
    }): Promise<Result<ConnectionWithDetails | ConnectionDetailsWithoutCredentials, NangoError>> {
        let resolvedConnection: DBConnectionDecrypted | ConnectionWithoutCredentials | undefined = connection;
        if (!resolvedConnection && includeCredentials) {
            const connectionResult = await this.getConnection(connectionId, providerConfigKey, environmentId);
            if (connectionResult.error || !connectionResult.response) {
                return Err(connectionResult.error || new NangoError('unknown_connection', { connectionId, providerConfigKey }));
            }
            resolvedConnection = connectionResult.response;
        }

        const result = await db.knex
            .select<
                ConnectionWithoutCredentials & {
                    provider: string;
                    end_user: DBEndUser | null;
                    active_logs: { type: string; log_id: string }[];
                }
            >(
                ...(!resolvedConnection ? CONNECTION_COLUMNS_WITHOUT_CREDENTIALS : []),
                '_nango_configs.provider',
                db.knex.raw('row_to_json(end_users.*) as end_user'),
                db.knex.raw(
                    `COALESCE(
                        (
                            SELECT json_agg(json_build_object('type', type, 'log_id', log_id))
                            FROM ${ACTIVE_LOG_TABLE}
                            WHERE connection_id = _nango_connections.id AND active = true
                        ),
                        '[]'::json
                    ) as active_logs`
                )
            )
            .from('_nango_connections')
            .innerJoin('_nango_configs', '_nango_connections.config_id', '_nango_configs.id')
            .leftJoin('end_users', 'end_users.id', '_nango_connections.end_user_id')
            .where({
                '_nango_connections.connection_id': connectionId,
                '_nango_connections.environment_id': environmentId,
                '_nango_connections.deleted': false,
                '_nango_configs.unique_key': providerConfigKey
            })
            .first();
        if (!result) {
            return Err(new NangoError('unknown_connection', { connectionId, providerConfigKey }));
        }

        if (!resolvedConnection) {
            const { provider: _provider, end_user: _endUser, active_logs: _activeLogs, ...connectionWithoutCredentials } = result;
            resolvedConnection = connectionWithoutCredentials;
        }

        return Ok({
            connection: resolvedConnection,
            endUser: result.end_user,
            activeLogs: result.active_logs,
            provider: result.provider
        });
    }

    public async getConnectionWithCredentials({
        account,
        environment,
        connectionId,
        integrationId,
        onRefreshFailed,
        onRefreshSuccess,
        forceRefresh = false,
        returnRefreshToken = false,
        refreshGithubAppJwtToken = false
    }: {
        account: DBTeam;
        environment: EnvironmentWithoutSecrets;
        connectionId: string;
        integrationId: string;
        forceRefresh?: boolean;
        returnRefreshToken?: boolean;
        refreshGithubAppJwtToken?: boolean;
    } & RefreshHooks): Promise<Result<RetrievedConnection, GetConnectionError>> {
        try {
            const integration = await (this.dependencies?.configService ?? configService).getProviderConfig(integrationId, environment.id);
            if (!integration) {
                return Err(new GetConnectionError({ code: 'unknown_provider_config', message: 'Provider does not exists', status: 400 }));
            }

            const connectionResult = await this.getConnection(connectionId, integrationId, environment.id);
            if (connectionResult.error || !connectionResult.response) {
                return Err(new GetConnectionError({ code: 'not_found', message: 'Failed to find connection', status: 404, cause: connectionResult.error }));
            }

            const credentialResult = await (this.dependencies?.refreshOrTestCredentials ?? defaultRefreshOrTestCredentials)({
                account,
                environment,
                connection: connectionResult.response,
                integration,
                logContextGetter,
                instantRefresh: forceRefresh,
                onRefreshSuccess,
                onRefreshFailed,
                refreshGithubAppJwtToken
            });

            if (credentialResult.isErr()) {
                const { connection: _connection, ...payload } = credentialResult.error.payload || {};
                const connectionWithDetails = await this.getConnectionWithDetails({
                    connectionId,
                    providerConfigKey: integrationId,
                    environmentId: environment.id,
                    connection: connectionResult.response
                });
                return Err(
                    new GetConnectionError({
                        code: 'invalid_credentials',
                        message: credentialResult.error.message || 'Failed to refresh or test credentials',
                        status: credentialResult.error.status,
                        payload,
                        ...(connectionWithDetails.isOk()
                            ? {
                                  connection: toRetrievedConnection(
                                      withoutStoredCredentials(withoutRefreshTokensFromConnectionDetails(connectionWithDetails.value))
                                  )
                              }
                            : {}),
                        cause: credentialResult.error
                    })
                );
            }

            const connectionWithDetails = await this.getConnectionWithDetails({
                connectionId,
                providerConfigKey: integrationId,
                environmentId: environment.id,
                connection: credentialResult.value
            });
            if (connectionWithDetails.isErr()) {
                return Err(new GetConnectionError({ code: 'get_failed', message: 'Failed to get connection', cause: connectionWithDetails.error }));
            }
            const connectionDetails = withoutStoredCredentials(
                returnRefreshToken ? connectionWithDetails.value : withoutRefreshTokensFromConnectionDetails(connectionWithDetails.value)
            );
            const credentials = returnRefreshToken
                ? credentialResult.value.credentials
                : withoutRefreshTokensFromCredentials(credentialResult.value.credentials, connectionWithDetails.value.provider);

            return Ok(toRetrievedConnection(connectionDetails, credentials));
        } catch (err) {
            return Err(new GetConnectionError({ code: 'get_failed', message: 'Failed to get connection', cause: err }));
        }
    }

    public async getConnectionWithoutCredentials({
        environmentId,
        connectionId,
        integrationId
    }: {
        environmentId: number;
        connectionId: string;
        integrationId: string;
    }): Promise<Result<RetrievedConnection, GetConnectionError>> {
        try {
            const integration = await (this.dependencies?.configService ?? configService).getProviderConfig(integrationId, environmentId);
            if (!integration) {
                return Err(new GetConnectionError({ code: 'unknown_provider_config', message: 'Provider does not exists', status: 400 }));
            }

            const connectionWithDetails = await this.getConnectionWithDetails({
                connectionId,
                providerConfigKey: integrationId,
                environmentId,
                includeCredentials: false
            });
            if (connectionWithDetails.isErr()) {
                return Err(
                    new GetConnectionError({ code: 'not_found', message: 'Failed to find connection', status: 404, cause: connectionWithDetails.error })
                );
            }
            return Ok(toRetrievedConnection(withoutStoredCredentials(withoutRefreshTokensFromConnectionDetails(connectionWithDetails.value))));
        } catch (err) {
            return Err(new GetConnectionError({ code: 'get_failed', message: 'Failed to get connection', cause: err }));
        }
    }

    public async getConnectionForPrivateApi({
        connectionId,
        providerConfigKey,
        environmentId
    }: {
        connectionId: string;
        providerConfigKey: string;
        environmentId: number;
    }): Promise<Result<{ connection: DBConnectionDecrypted; end_user: DBEndUser }>> {
        const result = await db.knex
            .select<{
                connection: DBConnectionAsJSONRow;
                end_user: DBEndUser;
            }>(db.knex.raw('row_to_json(_nango_connections.*) as connection'), db.knex.raw('row_to_json(end_users.*) as end_user'))
            .from(`_nango_connections`)
            .leftJoin('end_users', 'end_users.id', '_nango_connections.end_user_id')
            .where({ connection_id: connectionId, provider_config_key: providerConfigKey, '_nango_connections.environment_id': environmentId, deleted: false })
            .first();
        if (!result) {
            return Err('failed_to_fetch_connection');
        }

        return Ok({ connection: getEncryptionManager().decryptConnection(result.connection), end_user: result.end_user });
    }

    public async updateConnection(connection: DBConnectionDecrypted): Promise<DBConnectionDecrypted | undefined> {
        const res = await db.knex
            .from<DBConnection>(`_nango_connections`)
            .where({
                connection_id: connection.connection_id,
                provider_config_key: connection.provider_config_key,
                environment_id: connection.environment_id,
                deleted: false
            })
            .update(getEncryptionManager().encryptConnection(connection))
            .returning('*');

        if (!res[0]) {
            return undefined;
        }

        return getEncryptionManager().decryptConnection(res[0]);
    }

    public async markConnectionAuthFailed({ id }: { id: number }): Promise<void> {
        const now = new Date();
        await db.knex.from<DBConnection>(`_nango_connections`).where({ id }).update({
            updated_at: now,
            last_refresh_failure: now,
            last_refresh_success: null,
            refresh_attempts: MAX_CONSECUTIVE_DAYS_FAILED_REFRESH,
            refresh_exhausted: true
        });
    }

    public async setRefreshFailure({ id, lastRefreshFailure, currentAttempt }: { id: number; lastRefreshFailure?: Date | null; currentAttempt: number }) {
        let attempt = currentAttempt || 1;
        const now = new Date();

        // Only increment once per day to avoid burst failed refresh invalidating a connection (e.g: provider being down)
        if (
            lastRefreshFailure &&
            (lastRefreshFailure.getFullYear() < now.getFullYear() ||
                lastRefreshFailure.getMonth() < now.getMonth() ||
                lastRefreshFailure.getDate() < now.getDate())
        ) {
            attempt += 1;
        }

        await db.knex
            .from<DBConnection>(`_nango_connections`)
            .where({ id })
            .update({
                updated_at: now,
                last_refresh_failure: now,
                last_refresh_success: null,
                refresh_attempts: attempt,
                refresh_exhausted: attempt >= MAX_CONSECUTIVE_DAYS_FAILED_REFRESH
            });
    }

    public async getConnectionConfig(connection: Pick<DBConnection, 'connection_id' | 'provider_config_key' | 'environment_id'>): Promise<ConnectionConfig> {
        const result = await db.knex.from<DBConnection>(`_nango_connections`).select('connection_config').where({
            connection_id: connection.connection_id,
            provider_config_key: connection.provider_config_key,
            environment_id: connection.environment_id,
            deleted: false
        });

        if (!result || result.length == 0 || !result[0]) {
            return {};
        }

        return result[0].connection_config;
    }

    public async getWebhookUrlOverride(connection: Pick<DBConnection, 'connection_id' | 'provider_config_key' | 'environment_id'>): Promise<string | null> {
        const result = await db.knex.from<DBConnection>(`_nango_connections`).select('webhook_url_override').where({
            connection_id: connection.connection_id,
            provider_config_key: connection.provider_config_key,
            environment_id: connection.environment_id,
            deleted: false
        });

        return result[0]?.webhook_url_override ?? null;
    }

    public async getWebhookUrlOverridesByConnectionIds({
        connectionIds,
        provider_config_key,
        environment_id
    }: {
        connectionIds: string[];
        provider_config_key: string;
        environment_id: number;
    }): Promise<Map<string, string>> {
        const webhookUrlOverrideByConnectionId = new Map<string, string>();
        if (connectionIds.length === 0) {
            return webhookUrlOverrideByConnectionId;
        }

        const result = await db.knex
            .from<DBConnection>(`_nango_connections`)
            .select('connection_id', 'webhook_url_override')
            .whereIn('connection_id', connectionIds)
            .where({ provider_config_key, environment_id, deleted: false });

        for (const row of result) {
            if (row.webhook_url_override) {
                webhookUrlOverrideByConnectionId.set(row.connection_id, row.webhook_url_override);
            }
        }

        return webhookUrlOverrideByConnectionId;
    }

    public async countConnections({ environmentId, providerConfigKey }: { environmentId: number; providerConfigKey: string }): Promise<number> {
        const res = await db.knex
            .from<DBConnection>(`_nango_connections`)
            .where({ environment_id: environmentId, provider_config_key: providerConfigKey, deleted: false })
            .count<{ count: string }>('*')
            .first();

        return res?.count ? Number(res.count) : 0;
    }

    public async getConnectionsByEnvironmentAndConfig(environment_id: number, providerConfigKey: string): Promise<ConnectionInternal[]> {
        const result = await db.knex
            .from<DBConnection>(`_nango_connections`)
            .select<
                Pick<DBConnection, 'id' | 'connection_id' | 'provider_config_key' | 'environment_id' | 'connection_config'>[]
            >('id', 'connection_id', 'provider_config_key', 'environment_id', 'connection_config')
            .where({ environment_id, provider_config_key: providerConfigKey, deleted: false });

        if (!result || result.length == 0 || !result[0]) {
            return [];
        }

        return result;
    }

    public async getConnectionsByEnvironmentAndConfigId(
        trx: Knex,
        { environmentId, configId }: { environmentId: number; configId: number }
    ): Promise<Result<DBConnection[]>> {
        try {
            const connections = await trx
                .from<DBConnection>('_nango_connections')
                .select('*')
                .where({ environment_id: environmentId, config_id: configId, deleted: false });
            return Ok(connections);
        } catch (err) {
            return Err(new Error('Failed to get connections by environment and config ID', { cause: err }));
        }
    }

    public async copyConnections(connections: DBConnection[], environment_id: number, config_id: number) {
        const newConnections = connections.map((connection) => {
            return {
                ...connection,
                id: undefined,
                environment_id,
                config_id
            };
        });

        await db.knex.batchInsert('_nango_connections', newConnections);
    }

    public async getStaleConnections({
        days,
        limit,
        cursor
    }: {
        days: number;
        limit: number;
        cursor?: number | undefined;
    }): Promise<{ connection: DBConnectionAsJSONRow; account: DBTeam; environment: DBEnvironment; cursor: number; integration: ProviderConfig }[]> {
        const dateThreshold = new Date();
        dateThreshold.setDate(dateThreshold.getDate() - days);

        type T = Awaited<ReturnType<ConnectionService['getStaleConnections']>>;

        const query = db
            .readOnly<DBConnection>(`_nango_connections`)
            .join('_nango_configs', '_nango_connections.config_id', '_nango_configs.id')
            .join('_nango_environments', '_nango_connections.environment_id', '_nango_environments.id')
            .join('_nango_accounts', '_nango_environments.account_id', '_nango_accounts.id')
            .leftJoin('providers_shared_credentials', '_nango_configs.shared_credentials_id', 'providers_shared_credentials.id')
            .select<(T[number] & { shared_credentials: SharedCredentials | null })[]>(
                db.knex.raw('row_to_json(_nango_connections.*) as connection'),
                db.knex.raw('row_to_json(_nango_configs.*) as integration'),
                db.knex.raw('row_to_json(_nango_environments.*) as environment'),
                db.knex.raw('row_to_json(_nango_accounts.*) as account'),
                'providers_shared_credentials.credentials as shared_credentials'
            )
            .where('_nango_connections.deleted', false)
            .andWhere('_nango_environments.deleted', false)
            .andWhere((builder) => builder.where('refresh_exhausted', false).orWhereNull('refresh_exhausted'))
            .andWhere((builder) => builder.where('last_fetched_at', '<', dateThreshold).orWhereNull('last_fetched_at'))
            .orderBy('_nango_connections.id', 'asc')
            .limit(limit);

        if (cursor) {
            query.andWhere('_nango_connections.id', '>', cursor);
        }

        const result = await query;
        return (result || []).map(({ shared_credentials, ...row }) => {
            if (row.integration.shared_credentials_id && shared_credentials) {
                Object.assign(row.integration, {
                    oauth_client_id: shared_credentials.oauth_client_id,
                    oauth_client_secret: shared_credentials.oauth_client_secret,
                    oauth_scopes: shared_credentials.oauth_scopes,
                    oauth_client_secret_iv: shared_credentials.oauth_client_secret_iv,
                    oauth_client_secret_tag: shared_credentials.oauth_client_secret_tag
                });
            }
            return row;
        });
    }

    public async replaceMetadata(ids: number[], metadata: Metadata, trx: Knex | Knex.Transaction) {
        await trx.from<DBConnection>(`_nango_connections`).whereIn('id', ids).andWhere({ deleted: false }).update({ metadata });
    }

    public async replaceConnectionConfig(connection: Pick<DBConnection, 'id'>, config: ConnectionConfig) {
        await db.knex.from<DBConnection>(`_nango_connections`).where({ id: connection.id, deleted: false }).update({ connection_config: config });
    }

    public async updateWebhookUrlOverride(connection: Pick<DBConnection, 'id'>, webhookUrlOverride: string | null): Promise<void> {
        await db.knex
            .from<DBConnection>(`_nango_connections`)
            .where({ id: connection.id, deleted: false })
            .update({ webhook_url_override: webhookUrlOverride });
    }

    public async updateMetadata(connections: Pick<DBConnection, 'id' | 'metadata'>[], metadata: Metadata): Promise<void> {
        await db.knex.transaction(async (trx) => {
            for (const connection of connections) {
                const newMetadata = { ...connection.metadata, ...metadata };
                await this.replaceMetadata([connection.id], newMetadata, trx);
            }
        });
    }

    public async updateConnectionConfig(
        connection: Pick<DBConnection, 'id' | 'connection_id' | 'provider_config_key' | 'environment_id'>,
        config: ConnectionConfig
    ): Promise<ConnectionConfig> {
        const existingConfig = await this.getConnectionConfig(connection);
        const newConfig = { ...existingConfig, ...config };
        await this.replaceConnectionConfig(connection, newConfig);

        return newConfig;
    }

    public async unsetConnectionConfigAttributes(
        connection: Pick<DBConnection, 'id' | 'connection_id' | 'provider_config_key' | 'environment_id'>,
        keys: string[]
    ): Promise<ConnectionConfig> {
        const existingConfig = await this.getConnectionConfig(connection);

        const newConfig = Object.fromEntries(Object.entries(existingConfig).filter(([key]) => !keys.includes(key)));

        await this.replaceConnectionConfig(connection, newConfig);

        return newConfig;
    }

    public async findConnectionsByConnectionConfigValue(
        key: string,
        value: string,
        environmentId: number,
        configId?: number
    ): Promise<DBConnectionDecrypted[] | null> {
        const result = await db.knex
            .from<DBConnection>(`_nango_connections`)
            .select('*')
            .where({ environment_id: environmentId })
            .modify((query) => {
                if (typeof configId === 'number') {
                    query.andWhere({ config_id: configId });
                }
            })
            .whereRaw(`connection_config->>:key = :value AND deleted = false`, { key, value });

        if (!result || result.length == 0) {
            return null;
        }

        return result.map((connection: DBConnection) => getEncryptionManager().decryptConnection(connection));
    }

    public async findConnectionsByMetadataValue({
        metadataProperty,
        payloadIdentifier,
        configId,
        environmentId
    }: {
        metadataProperty: string;
        payloadIdentifier: string;
        configId: number | undefined;
        environmentId: number;
    }): Promise<DBConnectionDecrypted[] | null> {
        if (!configId) {
            return null;
        }

        const result = await db.knex
            .from<DBConnection>(`_nango_connections`)
            .select('*')
            .where({ environment_id: environmentId, config_id: configId })
            // Match both scalar values (metadata.key === value) and set-like values (metadata.key contains value).
            // We escape the question mark so it doesn't try to bind it as a parameter.
            .where(db.knex.raw(`(metadata->>? = ? OR metadata->? \\? ?)`, [metadataProperty, payloadIdentifier, metadataProperty, payloadIdentifier]))
            .andWhere('deleted', false);

        if (!result || result.length == 0) {
            return null;
        }

        return result.map((connection) => getEncryptionManager().decryptConnection(connection));
    }

    public async findConnectionsByMultipleConnectionConfigValues(keyValuePairs: KeyValuePairs, environmentId: number): Promise<DBConnectionDecrypted[] | null> {
        let query = db.knex.from<DBConnection>(`_nango_connections`).select('*').where({ environment_id: environmentId });

        Object.entries(keyValuePairs).forEach(([key, value]) => {
            query = query.andWhereRaw(`connection_config->>:key = :value AND deleted = false`, { key, value });
        });

        const result = await query;

        if (!result || result.length == 0) {
            return null;
        }

        return result.map((connection) => getEncryptionManager().decryptConnection(connection));
    }

    /**
     * Only useful for private API
     */
    public async count({
        environmentId
    }: {
        environmentId: number;
    }): Promise<Result<{ total: number; withAuthError: number; withSyncError: number; withError: number }>> {
        const query = db.readOnly
            .from(`_nango_connections`)
            .select<{ total_connection: string; with_auth_error: string; with_sync_error: string; with_error: string }>(
                db.knex.raw('COUNT(DISTINCT _nango_connections.id) as total_connection'),
                db.knex.raw("COUNT(DISTINCT _nango_connections.id) FILTER (WHERE _nango_active_logs.type = 'auth') as with_auth_error"),
                db.knex.raw("COUNT(DISTINCT _nango_connections.id) FILTER (WHERE _nango_active_logs.type = 'sync') as with_sync_error"),
                db.knex.raw('COUNT(DISTINCT _nango_connections.id) FILTER (WHERE _nango_active_logs.type IS NOT NULL) as with_error')
            )
            .leftJoin('_nango_active_logs', (join) => {
                join.on('_nango_active_logs.connection_id', '_nango_connections.id').andOnVal('active', true);
            })
            .where({
                '_nango_connections.environment_id': environmentId,
                '_nango_connections.deleted': false
            })
            .first();

        const res = await query;
        if (!res) {
            return Err('failed_to_count');
        }

        return Ok({
            total: Number(res.total_connection),
            withAuthError: Number(res.with_auth_error),
            withSyncError: Number(res.with_sync_error),
            withError: Number(res.with_error)
        });
    }

    /**
     * List connections with associated data (active_logs, end_users) and pagination
     * If you want the raw list, use something else
     */
    public async listConnections({
        accountId,
        environmentId,
        connectionId,
        integrationIds,
        withError,
        search,
        endUserId,
        endUserOrganizationId,
        tags,
        limit = 1000,
        page = 0
    }: {
        accountId: number;
        environmentId: number;
        connectionId?: string | undefined;
        integrationIds?: string[] | undefined;
        withError?: boolean | undefined;
        search?: string | undefined;
        endUserId?: string | undefined;
        endUserOrganizationId?: string | undefined;
        tags?: Record<string, string> | undefined;
        limit?: number;
        page?: number | undefined;
    }): Promise<{ connection: DBConnectionAsJSONRow; end_user: DBEndUser | null; active_logs: [{ type: string; log_id: string }]; provider: string }[]> {
        const query = db.readOnly
            // Filter and paginate connections
            .with('filtered_connections', (qb) => {
                const subQuery = qb
                    .select('_nango_connections.id')
                    .from('_nango_connections')
                    .where('_nango_connections.environment_id', environmentId)
                    .where('_nango_connections.deleted', false);

                // Filter by specific connection ID
                if (connectionId) {
                    subQuery.where('_nango_connections.connection_id', connectionId);
                }

                // Filter by integration IDs
                if (integrationIds) {
                    subQuery.join('_nango_configs', '_nango_connections.config_id', '_nango_configs.id').whereIn('_nango_configs.unique_key', integrationIds);
                }

                // Filter by tags (JSONB containment using GIN index)
                if (tags && Object.keys(tags).length > 0) {
                    subQuery.whereRaw('_nango_connections.tags @> ?::jsonb', [JSON.stringify(tags)]);
                }

                if (endUserId) {
                    // The end_users index leads with account_id, environment_id; ANY(ARRAY()) keeps both in its condition, IN (subquery) doesn't.
                    // Any of the account's environments: copyConnections keeps the dev environment's end user.
                    subQuery.whereIn(
                        '_nango_connections.end_user_id',
                        db.knex
                            .select('end_users.id')
                            .from('end_users')
                            .where('end_users.account_id', accountId)
                            .whereRaw('end_users.environment_id = ANY(ARRAY(?))', [
                                db.knex.select('id').from('_nango_environments').where('account_id', accountId)
                            ])
                            .where('end_users.end_user_id', endUserId)
                    );
                }

                if (endUserOrganizationId || search) {
                    subQuery.leftJoin('end_users', 'end_users.id', '_nango_connections.end_user_id');

                    if (endUserOrganizationId) {
                        subQuery.where('end_users.organization_id', endUserOrganizationId);
                    }

                    if (search) {
                        subQuery.where(function () {
                            this.whereRaw('_nango_connections.connection_id ILIKE ?', `%${search}%`)
                                .orWhereRaw('end_users.display_name ILIKE ?', `%${search}%`)
                                .orWhereRaw('end_users.email ILIKE ?', `%${search}%`);
                        });
                    }
                }

                if (withError === false) {
                    // Only connections without active logs
                    subQuery.whereNotExists(function () {
                        this.select(db.knex.raw('1'))
                            .from(ACTIVE_LOG_TABLE)
                            .whereRaw(`${ACTIVE_LOG_TABLE}.connection_id = _nango_connections.id`)
                            .where(`${ACTIVE_LOG_TABLE}.active`, true);
                    });
                } else if (withError === true) {
                    // Only connections with active logs
                    subQuery.whereExists(function () {
                        this.select(db.knex.raw('1'))
                            .from(ACTIVE_LOG_TABLE)
                            .whereRaw(`${ACTIVE_LOG_TABLE}.connection_id = _nango_connections.id`)
                            .where(`${ACTIVE_LOG_TABLE}.active`, true);
                    });
                }

                return subQuery
                    .orderBy([
                        { column: '_nango_connections.created_at', order: 'desc' },
                        { column: '_nango_connections.id', order: 'desc' }
                    ])
                    .limit(limit)
                    .offset(page * limit);
            })
            // Aggregate active logs for filtered connections
            .with('active_logs_agg', (qb) => {
                return qb
                    .select('connection_id')
                    .select(db.knex.raw(`json_agg(json_build_object('type', type, 'log_id', log_id)) as active_logs`))
                    .from(ACTIVE_LOG_TABLE)
                    .where('active', true)
                    .whereRaw('connection_id = ANY(ARRAY(SELECT id FROM filtered_connections))')
                    .groupBy('connection_id');
            })
            // Join all data together
            .select(
                db.knex.raw('row_to_json(_nango_connections.*) as connection'),
                db.knex.raw('row_to_json(end_users.*) as end_user'),
                db.knex.raw(`COALESCE(active_logs_agg.active_logs, '[]'::json) as active_logs`),
                '_nango_configs.provider'
            )
            .from('_nango_connections')
            .innerJoin('filtered_connections', 'filtered_connections.id', '_nango_connections.id')
            .innerJoin('_nango_configs', '_nango_connections.config_id', '_nango_configs.id')
            .leftJoin('end_users', 'end_users.id', '_nango_connections.end_user_id')
            .leftJoin('active_logs_agg', 'active_logs_agg.connection_id', '_nango_connections.id')
            .orderBy([
                { column: '_nango_connections.created_at', order: 'desc' },
                { column: '_nango_connections.id', order: 'desc' }
            ]);

        return await query;
    }

    /**
     * `tagSelectors` is an OR between the tag objects, and an AND between the tags inside each one.
     * Pinned connections survive the candidate sample so a caller can check them without listing
     * every match.
     */
    public async groupConnectionMatchesByIntegration({
        environmentId,
        tagSelectors,
        pinnedConnections,
        candidateSampleSize,
        candidateOrder = 'newest_first',
        database = db.readOnly
    }: {
        environmentId: number;
        tagSelectors: Tags[];
        pinnedConnections: { integrationId: string; connectionId: string }[];
        candidateSampleSize: number;
        candidateOrder?: 'newest_first' | 'oldest_first';
        database?: Knex;
    }): Promise<ConnectionIntegrationMatchRow[]> {
        if (tagSelectors.length === 0) {
            return [];
        }

        const containment = tagSelectors.map(() => '_nango_connections.tags @> ?::jsonb').join(' OR ');
        const containmentBindings = tagSelectors.map((tags) => JSON.stringify(tags));

        return await database
            .with('matched', (qb) => {
                qb.select(
                    '_nango_connections.id',
                    '_nango_connections.connection_id',
                    '_nango_connections.config_id',
                    '_nango_connections.tags',
                    '_nango_connections.created_at',
                    '_nango_configs.unique_key as integration_id',
                    '_nango_configs.provider as provider'
                )
                    .from('_nango_connections')
                    .innerJoin('_nango_configs', '_nango_configs.id', '_nango_connections.config_id')
                    .where('_nango_connections.environment_id', environmentId)
                    .where('_nango_connections.deleted', false)
                    .where('_nango_configs.deleted', false)
                    .whereRaw(`(${containment})`, containmentBindings);
            })
            .with('ranked', (qb) => {
                qb.select('matched.*', database.raw('COUNT(*) OVER (PARTITION BY integration_id) as match_count'))
                    .rowNumber('rn', (rn) => {
                        const order = candidateOrder === 'oldest_first' ? 'asc' : 'desc';
                        rn.partitionBy('integration_id').orderBy([
                            { column: 'created_at', order },
                            { column: 'id', order }
                        ]);
                    })
                    .from('matched');
            })
            .select<ConnectionIntegrationMatchRow[]>(
                'integration_id',
                'provider',
                database.raw('MAX(match_count)::int as match_count'),
                database.raw(
                    `JSON_AGG(JSON_BUILD_OBJECT('id', id, 'connection_id', connection_id, 'config_id', config_id, 'tags', tags) ORDER BY rn) as candidates`
                )
            )
            .from('ranked')
            .where((qb) => {
                qb.where('rn', '<=', candidateSampleSize);

                for (const pin of pinnedConnections) {
                    qb.orWhere((pinned) => {
                        pinned.where('integration_id', pin.integrationId).where('connection_id', pin.connectionId);
                    });
                }
            })
            .groupBy('integration_id', 'provider');
    }

    public async findExistingConnections({
        environmentId,
        connections
    }: {
        environmentId: number;
        connections: { integrationId: string; connectionId: string }[];
    }): Promise<ConnectionMatch[]> {
        if (connections.length === 0) {
            return [];
        }

        return await db.readOnly
            .select<ConnectionMatch[]>(
                '_nango_configs.unique_key as integration_id',
                '_nango_configs.provider',
                db.knex.raw(
                    `JSON_BUILD_OBJECT('id', _nango_connections.id, 'connection_id', _nango_connections.connection_id, 'config_id', _nango_connections.config_id, 'tags', _nango_connections.tags) as candidate`
                )
            )
            .from('_nango_connections')
            .innerJoin('_nango_configs', '_nango_configs.id', '_nango_connections.config_id')
            .where('_nango_connections.environment_id', environmentId)
            .where('_nango_connections.deleted', false)
            .where('_nango_configs.deleted', false)
            .whereRaw(
                `(_nango_configs.unique_key, _nango_connections.connection_id) IN (${connections.map(() => '(?, ?)').join(', ')})`,
                connections.flatMap((connection) => [connection.integrationId, connection.connectionId])
            );
    }

    /**
     * Soft-deletes the connection. When it returns 1, `deleteFunctionsOfConnection` has to be called in the same transaction,
     * and `afterConnectionDeleted` once it is committed.
     */
    public async deleteConnection(
        trx: Knex,
        {
            connection,
            providerConfigKey,
            environmentId,
            deletedAt
        }: {
            connection: DBConnectionDecrypted;
            providerConfigKey: string;
            environmentId: number;
            deletedAt: Date;
        }
    ): Promise<number> {
        return await trx
            .from(`_nango_connections`)
            .where({
                connection_id: connection.connection_id,
                provider_config_key: providerConfigKey,
                environment_id: environmentId,
                deleted: false
            })
            .update({ deleted: true, deleted_at: deletedAt });
    }

    /**
     * Soft-deletes the function instances of the connection and their schedules.
     * The schedules are not restored by a rollback, so this is the last write of the transaction.
     */
    public async deleteFunctionsOfConnection(
        trx: Knex,
        { connection, orchestrator }: { connection: DBConnectionDecrypted; orchestrator: Orchestrator }
    ): Promise<void> {
        const functionsDeletion = await functionLifecycle.softDeleteInstancesForConnection(trx, { connection });
        if (functionsDeletion.isErr()) {
            throw functionsDeletion.error;
        }

        const instanceIds = functionsDeletion.value.map((instance) => instance.id);
        if (instanceIds.length > 0) {
            const schedulesDeletion = await orchestrator.deleteFunctionSchedules({
                environmentId: connection.environment_id,
                instanceIds
            });
            if (schedulesDeletion.isErr()) {
                throw schedulesDeletion.error;
            }
        }
    }

    public async afterConnectionDeleted({
        connection,
        environmentId,
        orchestrator,
        slackService
    }: {
        connection: DBConnectionDecrypted;
        environmentId: number;
        orchestrator: Orchestrator;
        slackService: SlackService;
    }): Promise<void> {
        await syncManager.softDeleteSyncsByConnection(connection, orchestrator);
        await slackService.closeOpenNotificationForConnection({ connectionId: connection.id, environmentId });
    }

    public async ensureFunctionInstances({
        connection,
        orchestrator
    }: {
        connection: Pick<DBConnection, 'id' | 'connection_id' | 'provider_config_key' | 'environment_id'>;
        orchestrator: Pick<Orchestrator, 'scheduleFunctions'>;
    }): Promise<Result<void>> {
        try {
            return await db.knex.transaction(async (trx) => {
                const activeConnection = await trx
                    .from('_nango_connections')
                    .select('id')
                    .where({ id: connection.id, deleted: false })
                    .forUpdate() // Lock the row to prevent deletion during instance creation
                    .first();
                if (!activeConnection) {
                    return Ok(undefined);
                }

                return await functionLifecycle.ensureForConnection(trx, { connection, orchestrator });
            });
        } catch (err) {
            return Err(new Error('failed_to_ensure_function_instances_for_connection', { cause: err }));
        }
    }

    public async updateLastFetched(id: number): Promise<void> {
        // the query can be called concurrently
        // we therefore first attempt to lock the row
        // if lock can't be acquired, the update is skipped without waiting
        // in order to avoid excessive db locking/waiting
        await db
            .knex('_nango_connections')
            .whereIn('id', function () {
                this.select('id').from('_nango_connections').where({ id, deleted: false }).forUpdate().skipLocked();
            })
            .update({ last_fetched_at: db.knex.fn.now() });
    }

    // Parses and arbitrary object (e.g. a server response or a user provided auth object) into AuthCredentials.
    // Throws if values are missing/missing the input is malformed.
    public parseRawCredentials(
        rawCredentials: object,
        authMode: AuthModeType,
        template?: ProviderOAuth2 | ProviderTwoStep | ProviderCustom
    ): AllAuthCredentials {
        const rawCreds = rawCredentials as Record<string, any>;

        switch (authMode) {
            case 'OAUTH2': {
                let accessToken: string | undefined = rawCreds['access_token'];
                let tokenContext: Record<string, any> = rawCreds;

                if (!accessToken && template && 'alternate_access_token_response_path' in template && template.alternate_access_token_response_path) {
                    const alternateValue = extractValueByPath(rawCreds, template.alternate_access_token_response_path);
                    if (alternateValue && typeof alternateValue === 'object') {
                        // Path points to an object — extract access_token from it and use the whole object as context
                        // so refresh_token/expires_in are also picked up.
                        tokenContext = alternateValue as Record<string, any>;
                        accessToken = tokenContext['access_token'];
                    } else {
                        accessToken = alternateValue;
                    }
                }

                if (!accessToken) {
                    throw new NangoError(`incomplete_raw_credentials`);
                }
                let expiresAt: Date | undefined;

                if (tokenContext['expires_at']) {
                    expiresAt = parseTokenExpirationDate(tokenContext['expires_at']);
                } else if (tokenContext['expires_in']) {
                    expiresAt = new Date(Date.now() + Number.parseInt(tokenContext['expires_in'], 10) * 1000);
                }

                const oauth2Creds: OAuth2Credentials = {
                    type: 'OAUTH2',
                    access_token: accessToken,
                    refresh_token: tokenContext['refresh_token'],
                    expires_at: expiresAt,
                    raw: rawCreds
                };

                return oauth2Creds;
            }

            case 'OAUTH1': {
                if (!rawCreds['oauth_token'] || !rawCreds['oauth_token_secret']) {
                    throw new NangoError(`incomplete_raw_credentials`);
                }

                const oauth1Creds: OAuth1Credentials = {
                    type: 'OAUTH1',
                    oauth_token: rawCreds['oauth_token'],
                    oauth_token_secret: rawCreds['oauth_token_secret'],
                    raw: rawCreds
                };

                return oauth1Creds;
            }

            case 'OAUTH2_CC': {
                if (!rawCreds['access_token'] && !(rawCreds['data'] && rawCreds['data']['token']) && !rawCreds['jwt']) {
                    throw new NangoError(`incomplete_raw_credentials`);
                }

                const token = rawCreds['access_token'] || (rawCreds['data'] && rawCreds['data']['token']) || rawCreds['jwt'];

                let expiresAt: Date | undefined;

                //fiserv returns expires_in in milliseconds
                if (rawCreds['expires_at']) {
                    expiresAt = parseTokenExpirationDate(rawCreds['expires_at']);
                } else if (rawCreds['expires_in']) {
                    const expiresIn = Number.parseInt(rawCreds['expires_in'], 10);
                    const multiplier = template && 'expires_in_unit' in template && template.expires_in_unit === 'milliseconds' ? 1 : 1000;
                    expiresAt = new Date(Date.now() + expiresIn * multiplier);
                } else if (typeof token === 'string') {
                    expiresAt = jwtExpiresAt(token, REFRESH_MARGIN_MS);
                }

                if (!expiresAt) {
                    expiresAt = new Date(Date.now() + DEFAULT_OAUTHCC_EXPIRES_AT_MS);
                }

                const oauth2Creds: OAuth2ClientCredentials = {
                    type: 'OAUTH2_CC',
                    token,
                    client_id: '',
                    client_secret: '',
                    expires_at: expiresAt,
                    raw: rawCreds
                };

                return oauth2Creds;
            }

            case 'TWO_STEP': {
                if (!template || !('token_response' in template)) {
                    throw new NangoError(`Token response structure is missing for TWO_STEP.`);
                }

                const tokenPath = template.token_response.token;
                const refreshTokenPath = template.token_response.refresh_token;
                const expirationPath = template.token_response?.token_expiration;
                const expirationStrategy = template.token_response?.token_expiration_strategy ?? 'expireAt';

                const token = tokenPath ? extractValueByPath(rawCreds, tokenPath) : rawCreds;
                const refreshToken = refreshTokenPath ? extractValueByPath(rawCreds, refreshTokenPath) : undefined;
                const expiration = expirationPath ? extractValueByPath(rawCreds, expirationPath) : undefined;

                if (!token) {
                    throw new NangoError(`incomplete_raw_credentials`);
                }
                let expiresAt: Date | undefined;

                if (expirationStrategy === 'expireAt' && expiration) {
                    expiresAt = parseTokenExpirationDate(expiration);
                } else if (expirationStrategy === 'expireIn' && expiration) {
                    if (Number.isSafeInteger(Number(expiration))) {
                        expiresAt = new Date(Date.now() + Number(expiration) * 1000);
                    } else {
                        const durationMs = ms(expiration);
                        if (!durationMs) {
                            throw new NangoError(`Unsupported expiration format: ${expiration}`);
                        }
                        expiresAt = new Date(Date.now() + durationMs);
                    }
                    // token_expires_in_ms of 0 in the providers config is treated as undefined
                } else if (template.token_expires_in_ms != null) {
                    expiresAt = template.token_expires_in_ms > 0 ? new Date(Date.now() + template.token_expires_in_ms) : undefined;
                } else {
                    expiresAt = new Date(Date.now() + DEFAULT_INFINITE_EXPIRES_AT_MS);
                }

                if (!expiration && typeof token === 'string') {
                    const tokenExpiresAt = jwtExpiresAt(token, REFRESH_MARGIN_MS);
                    if (tokenExpiresAt && (!expiresAt || tokenExpiresAt < expiresAt)) {
                        expiresAt = tokenExpiresAt;
                    }
                }

                if (refreshToken) {
                    const refreshTokenExpiresAt = jwtExpiresAt(refreshToken, REFRESH_MARGIN_MS);
                    if (refreshTokenExpiresAt && (!expiresAt || refreshTokenExpiresAt < expiresAt)) {
                        expiresAt = refreshTokenExpiresAt;
                    }
                }

                const twoStepCredentials: TwoStepCredentials = {
                    type: 'TWO_STEP',
                    token: token,
                    expires_at: expiresAt,
                    refresh_token: refreshToken,
                    raw: rawCreds
                };

                return twoStepCredentials;
            }

            default:
                throw new NangoError(`Cannot parse credentials, unknown credentials type: ${JSON.stringify(rawCreds, undefined, 2)}`);
        }
    }

    public async getAppCredentialsAndFinishConnection(
        connectionId: string,
        integration: ProviderConfig,
        provider: ProviderGithubApp,
        connectionConfig: ConnectionConfig,
        logCtx: LogContext,
        connectionCreatedHook: (res: ConnectionUpsertResponse) => MaybePromise<void>,
        tags?: Tags,
        webhookUrlOverride?: string | null,
        onCreated?: OnConnectionCreated
    ): Promise<Result<ConnectionUpsertResponse | undefined, AuthCredentialsError>> {
        const create = await githubAppClient.createCredentials({
            integration,
            provider,
            connectionConfig
        });
        if (create.isErr()) {
            return Err(create.error);
        }

        const { jwtToken } = create.value;
        connectionConfig['jwtToken'] = jwtToken;

        const [updatedConnection] = await this.upsertConnection({
            connectionId,
            providerConfigKey: integration.unique_key,
            parsedRawCredentials: create.value,
            connectionConfig,
            webhookUrlOverride,
            environmentId: integration.environment_id,
            tags,
            onCreated
        });

        if (updatedConnection) {
            void connectionCreatedHook(updatedConnection);
        }

        void logCtx.info('App connection was approved and credentials were saved');
        return Ok(updatedConnection);
    }

    private async refreshGithubAppCredentials(
        provider: Provider,
        config: ProviderConfig,
        connection: DBConnectionDecrypted,
        logCtx: LogContextStateless,
        refreshGithubAppJwtToken: boolean = false
    ): Promise<Result<CombinedOauth2AppCredentials | AppCredentials, AuthCredentialsError>> {
        if (provider.auth_mode === 'APP') {
            const appResult = await githubAppClient.createCredentials({
                connection,
                integration: config,
                provider: provider as ProviderGithubApp,
                connectionConfig: connection.connection_config,
                refreshGithubAppJwtToken
            });

            if (appResult.isErr()) {
                return Err(appResult.error);
            }

            return Ok(appResult.value);
        }

        const [userResult, appResult] = await Promise.all([
            getFreshOAuth2Credentials({
                connection,
                config,
                provider: provider as ProviderOAuth2,
                logCtx
            }),
            githubAppClient.createCredentials({
                connection,
                integration: config,
                provider: provider as ProviderGithubApp,
                connectionConfig: connection.connection_config,
                refreshGithubAppJwtToken
            })
        ]);

        if (appResult.isErr()) {
            return Err(new NangoError('github_app_token_fetch_error'));
        }

        if (!userResult.success || !userResult.response) {
            const credentials: CombinedOauth2AppCredentials = {
                type: 'CUSTOM',
                user: null,
                app: appResult.value,
                raw: appResult.value
            };
            return Ok(credentials);
        }

        const credentials: CombinedOauth2AppCredentials = {
            type: 'CUSTOM',
            user: userResult.response,
            app: appResult.value,
            raw: appResult.value
        };

        return Ok(credentials);
    }

    public async getOauthClientCredentials({
        provider,
        client_id,
        client_secret,
        connectionConfig,
        logCtx,
        client_certificate,
        client_private_key
    }: {
        provider: ProviderOAuth2;
        client_id: string;
        client_secret?: string | undefined;
        connectionConfig: ConnectionConfig;
        logCtx: LogContextStateless;
        client_certificate?: string | undefined;
        client_private_key?: string | undefined;
    }): Promise<ServiceResponse<OAuth2ClientCredentials>> {
        const tokenUrl = typeof provider.token_url === 'string' ? provider.token_url : null;
        if (!tokenUrl?.trim()) {
            return { success: false, error: new NangoError('missing_token_url'), response: null };
        }
        const url = makeUrl(tokenUrl, connectionConfig);

        try {
            await assertSafeOAuthUrl(url.href);
        } catch (err) {
            const outboundErr = findOutboundUrlError(err);
            const reasonCode = outboundErr?.code ?? 'blocked';
            const errorMessage = outboundErr?.message ?? (err instanceof Error ? err.message : String(err));
            logger.error(`OAuth client credentials token URL blocked by outbound policy (host: ${url.host}, code: ${reasonCode})`);
            void logCtx.error('Token URL blocked by outbound policy', { host: url.host, code: reasonCode, error: errorMessage });
            return {
                success: false,
                error: new NangoError('client_credentials_fetch_error', { host: url.host, code: reasonCode, message: errorMessage }),
                response: null
            };
        }

        let interpolatedParams: Record<string, any> = {};
        if (provider.token_params) {
            interpolatedParams = interpolateObjectValues(provider.token_params, connectionConfig);
        }
        let tokenParams = interpolatedParams && Object.keys(interpolatedParams).length > 0 ? new URLSearchParams(interpolatedParams).toString() : '';

        if (connectionConfig['oauth_scopes'] && typeof connectionConfig['oauth_scopes'] === 'string') {
            const scope = connectionConfig['oauth_scopes'].split(',').join(provider.scope_separator || ' ');
            tokenParams += (tokenParams ? '&' : '') + `scope=${encodeURIComponent(scope)}`;
        }

        const headers: Record<string, string> = {};
        const params = new URLSearchParams();

        const bodyFormat = provider.body_format || 'form';
        if (bodyFormat !== 'query') {
            headers['Content-Type'] = bodyFormat === 'json' ? 'application/json' : 'application/x-www-form-urlencoded';
        }

        if (provider.token_request_auth_method === 'basic') {
            if (!client_secret) {
                throw new NangoError('missing_client_secret');
            }
            headers['Authorization'] = 'Basic ' + Buffer.from(client_id + ':' + client_secret).toString('base64');
        } else if (provider.token_request_auth_method === 'custom') {
            if (!client_secret) {
                throw new NangoError('missing_client_secret');
            }
            params.append('username', client_id);
            params.append('password', client_secret);
        } else if (provider.token_request_auth_method === 'private_key_jwt') {
            if (!client_private_key) {
                throw new NangoError('missing_client_private_key');
            }
            let privKeyPem: string;
            let kid: string;

            try {
                const privateJwk = JSON.parse(client_private_key) as { kid: string; [key: string]: unknown };
                kid = privateJwk.kid;
                privKeyPem = createPrivateKey({
                    key: privateJwk,
                    format: 'jwk'
                }).export({
                    type: 'pkcs8',
                    format: 'pem'
                }) as string;
            } catch (err) {
                throw new NangoError('invalid_client_private_key_format', { cause: err });
            }
            const now = Math.floor(Date.now() / 1000);

            const assertion = jwtClient.signJWT({
                payload: {
                    iss: client_id,
                    sub: client_id,
                    aud: url.toString(),
                    iat: now,
                    exp: now + 300,
                    jti: uuidv4()
                },
                secretOrPrivateKey: privKeyPem,
                options: { algorithm: 'RS256', keyid: kid }
            });
            params.append('client_id', client_id);
            params.append('client_assertion_type', 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer');
            params.append('client_assertion', assertion);
        } else {
            params.append('client_id', client_id);
            if (client_secret) {
                params.append('client_secret', client_secret);
            }
        }

        if (tokenParams) {
            const tokenParamsEntries = new URLSearchParams(tokenParams).entries();
            for (const [key, value] of tokenParamsEntries) {
                params.append(key, value);
            }
        }
        if (connectionConfig['authorization_params']) {
            for (const [key, value] of Object.entries(connectionConfig['authorization_params'])) {
                params.set(key, value);
            }
        }

        let agent: Agent = getOAuthSafeUndiciDispatcher();

        if (client_certificate && client_private_key) {
            try {
                const cert = formatPem(client_certificate, 'CERTIFICATE');
                const key = formatPem(client_private_key, 'PRIVATE KEY');

                if (
                    !/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----\n?$/.test(cert) ||
                    !/^-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----\n?$/.test(key)
                ) {
                    throw new NangoError('invalid_certificate_or_key_format');
                }

                agent = getOAuthSafeUndiciDispatcher({ cert, key, rejectUnauthorized: false });
            } catch (err) {
                throw new NangoError('invalid_certificate_or_key_format', { err });
            }
        }

        if (bodyFormat === 'query') {
            for (const [key, value] of params.entries()) {
                url.searchParams.append(key, value);
            }
        }

        const fetchRes = await loggedFetch<Record<string, any>>(
            {
                url,
                method: 'POST',
                headers,
                body: bodyFormat === 'query' ? null : bodyFormat === 'json' ? JSON.stringify(Object.fromEntries(params.entries())) : params.toString(),
                agent,
                redirect: getOAuthRedirectPolicy()
            },
            { logCtx, context: 'auth', valuesToFilter: [client_secret, client_private_key].filter(Boolean) as string[] }
        );
        if (fetchRes.isErr() || fetchRes.value.res.status >= 300) {
            const errorPayload = fetchRes.isOk() ? stringifyError({ response: { data: fetchRes.value.body } }) : stringifyError(fetchRes.error);
            const error = new NangoError('client_credentials_fetch_error', errorPayload);
            return { success: false, error, response: null };
        }

        const parsedCreds = this.parseRawCredentials(fetchRes.value.body, 'OAUTH2_CC', provider) as OAuth2ClientCredentials;

        parsedCreds.client_id = client_id;
        parsedCreds.client_secret = client_secret ?? '';
        parsedCreds.client_certificate = client_certificate;
        parsedCreds.client_private_key = client_private_key;

        return { success: true, error: null, response: parsedCreds };
    }

    public async getTwoStepCredentials(
        providerConfig: string,
        provider: ProviderTwoStep,
        dynamicCredentials: Record<string, any>,
        connectionConfig: Record<string, string>,
        refreshToken?: boolean,
        integrationConfig?: Record<string, string> | null
    ): Promise<ServiceResponse<TwoStepCredentials>> {
        const preconfiguredFields = getPreconfiguredTwoStepFields(provider, integrationConfig);
        const ownPreconfiguredValues = pickDefinedFields(dynamicCredentials, preconfiguredFields);
        dynamicCredentials = applyIntegrationConfigToTwoStepCredentials(provider, dynamicCredentials, integrationConfig);

        if (provider.signature) {
            const create = jwtClient.createCredentials({
                config: providerConfig,
                provider,
                dynamicCredentials,
                connectionConfig
            });

            if (create.isErr()) {
                return { success: false, error: create.error, response: null };
            }

            const { token } = create.value;
            dynamicCredentials['token'] = token;
        }

        // Regenerate the assertion on initial auth or when no refresh_token exists and when the assertion expires.
        if (provider.assertion && (refreshToken === false || refreshToken === undefined || !dynamicCredentials['refresh_token'])) {
            const { assertionOption: assertionOptionValue, ...credentials } = dynamicCredentials;
            const assertionOption = assertionOptionValue as Record<string, any> | undefined;

            const assertionType = provider.assertion.type;
            const existingAssertion = credentials['assertion'] as string | undefined;
            const assertionArgs = { provider, dynamicCredentials: credentials, connectionConfig, ...(assertionOption && { assertionOption }) };

            let create;
            if (assertionType === 'jwt') {
                if (provider.assertion.singleUse || !existingAssertion || assertionClient.isJwtAssertionExpired(existingAssertion)) {
                    create = assertionClient.generateJwtAssertion(assertionArgs);
                }
            } else if (!existingAssertion || assertionClient.isSamlAssertionExpired(existingAssertion)) {
                create = assertionClient.generateSamlAssertion(assertionArgs);
            }

            if (create) {
                if (create.isErr()) {
                    return { success: false, error: create.error, response: null };
                }

                credentials['assertion'] = create.value;

                Object.assign(dynamicCredentials, credentials);
            }
        }

        // Some providers may rate-limit the token URL because they offer a different endpoint for refreshing tokens.
        // In those cases, we need to use the refresh_url/token_url to refresh the token.
        const hasRefreshConfig = Boolean(provider.refresh_token_params || provider.refresh_token_headers);
        const hasRefreshToken = Boolean(dynamicCredentials['refresh_token']);
        const isRefresh = hasRefreshConfig && hasRefreshToken;

        const tokenUrl = isRefresh ? (provider.refresh_url ?? provider.token_url) : provider.token_url;
        const tokenParams = isRefresh ? provider.refresh_token_params : provider.token_params;
        const tokenHeaders = isRefresh ? (provider.refresh_token_headers ?? provider.token_headers) : provider.token_headers;

        if (typeof tokenUrl !== 'string' || !tokenUrl.trim()) {
            return { success: false, error: new NangoError('missing_token_url'), response: null };
        }

        const url = makeUrl(tokenUrl, { ...connectionConfig, ...dynamicCredentials }).toString();

        const bodyFormat = provider.body_format || 'json';

        let postBody: Record<string, any> | string = {};

        if (tokenParams) {
            for (const [key, value] of Object.entries(tokenParams)) {
                const strippedValue = stripCredential(value);

                if (typeof strippedValue === 'object' && strippedValue !== null) {
                    postBody[key] = interpolateObject(strippedValue, dynamicCredentials);
                } else if (typeof strippedValue === 'string') {
                    postBody[key] = interpolateString(strippedValue, dynamicCredentials);
                } else {
                    postBody[key] = strippedValue;
                }
            }
            postBody = interpolateObjectValues(postBody, connectionConfig);
        }

        const headers: Record<string, any> | string = {};

        if (tokenHeaders) {
            const headerValues = Object.values(tokenHeaders).filter((v): v is string => typeof v === 'string');
            const stableReplacers = getStableInterpolationReplacers(headerValues);
            for (const [key, value] of Object.entries(tokenHeaders)) {
                const strippedValue = stripCredential(value);
                if (typeof strippedValue === 'object' && strippedValue !== null) {
                    headers[key] = interpolateObject(strippedValue, dynamicCredentials, stableReplacers);
                } else if (typeof strippedValue === 'string') {
                    headers[key] = interpolateString(strippedValue, dynamicCredentials, stableReplacers);
                } else {
                    headers[key] = strippedValue;
                }
            }
        }

        try {
            await assertSafeOAuthUrl(url);

            let httpsAgent: https.Agent | undefined;
            if (provider.allow_unverified_https) {
                httpsAgent = buildUnverifiedHttpsAgent({
                    policy: getOAuthOutboundUrlPolicy(),
                    allowSelfSignedCert: connectionConfig['allowSelfSignedCert'] === 'true'
                });
            }

            const requestOptions = {
                headers,
                ...getOAuthAxiosRequestConfig(),
                ...(httpsAgent && { httpsAgent })
            };

            const bodyContent =
                bodyFormat === 'xml'
                    ? new XMLBuilder({
                          format: true,
                          indentBy: '  ',
                          attributeNamePrefix: '$',
                          ignoreAttributes: false
                      }).build(postBody)
                    : bodyFormat === 'form'
                      ? new URLSearchParams(postBody).toString()
                      : JSON.stringify(postBody);

            let response: any;
            if (provider.token_request_method === 'GET') {
                response = await axios.get(url.toString(), requestOptions);
            } else {
                response = await axios.post(url.toString(), bodyContent, requestOptions);
            }

            if (response.status !== 200 && response.status !== 201) {
                return { success: false, error: new NangoError('invalid_two_step_credentials'), response: null };
            }

            let responseData: any = response.data;

            if (bodyFormat === 'xml' && typeof response.data === 'string') {
                const parser = new XMLParser({
                    ignoreAttributes: false,
                    parseAttributeValue: true,
                    trimValues: true
                });

                responseData = parser.parse(response.data);
            }

            const extractedHeaderValues: Record<string, string> = {};
            if (provider.token_response_headers) {
                Object.assign(extractedHeaderValues, extractResponseHeaderValues(response.headers, provider.token_response_headers));
            }

            const stepResponses: any[] = [responseData];
            if (provider.additional_steps) {
                for (let stepIndex = 1; stepIndex <= provider.additional_steps.length; stepIndex++) {
                    const step = provider.additional_steps[stepIndex - 1];
                    if (!step) {
                        continue;
                    }

                    const applyInterpolation = (input: any, source: Record<string, any>) => {
                        if (typeof input === 'object' && input !== null) {
                            return interpolateObject(input, source);
                        } else if (typeof input === 'string') {
                            return interpolateString(input, source);
                        }
                        return input;
                    };

                    const isResolved = (val: any): val is string => typeof val === 'string' && !val.includes('${');

                    const resolveStepValue = (value: string): any => {
                        const stepNumber = extractStepNumber(value);
                        const stepResponsesObj = stepNumber !== null ? getStepResponse(stepNumber, stepResponses) : {};
                        const fromCredentials = applyInterpolation(stripCredential(value), dynamicCredentials);
                        const fromStepResponse = applyInterpolation(stripStepResponse(value), stepResponsesObj);
                        return isResolved(fromStepResponse)
                            ? fromStepResponse
                            : isResolved(fromCredentials)
                              ? fromCredentials
                              : (fromStepResponse ?? fromCredentials);
                    };

                    let stepPostBody: Record<string, any> = {};

                    if (step.token_params) {
                        for (const [key, value] of Object.entries(step.token_params)) {
                            stepPostBody[key] = resolveStepValue(value);
                        }
                        stepPostBody = interpolateObjectValues(stepPostBody, connectionConfig);
                    }

                    const stepNumberForURL = extractStepNumber(step.token_url);
                    const stepResponsesObjForURL = stepNumberForURL !== null ? getStepResponse(stepNumberForURL, stepResponses) : {};
                    const strippedTokenUrl = stripStepResponse(step.token_url);
                    const stepUrl = new URL(interpolateString(strippedTokenUrl, { connectionConfig, ...stepResponsesObjForURL })).toString();
                    await assertSafeOAuthUrl(stepUrl);
                    const stepBodyContent = bodyFormat === 'form' ? new URLSearchParams(stepPostBody).toString() : JSON.stringify(stepPostBody);

                    const stepHeaders: Record<string, string> = {};

                    if (step.token_headers) {
                        for (const [key, value] of Object.entries(step.token_headers)) {
                            stepHeaders[key] = resolveStepValue(value);
                        }
                    }

                    const stepRequestOptions = { headers: stepHeaders, ...getOAuthAxiosRequestConfig() };

                    let stepResponse: any;

                    if (step.token_request_method === 'GET') {
                        stepResponse = await axios.get(stepUrl, stepRequestOptions);
                    } else {
                        stepResponse = await axios.post(stepUrl, stepBodyContent, stepRequestOptions);
                    }

                    if (stepResponse.status !== 200) {
                        return { success: false, error: new NangoError(`invalid_two_step_credentials_step_${stepIndex}`), response: null };
                    }

                    stepResponses.push(stepResponse.data);
                    if (provider.token_response_headers) {
                        const stepValues = extractResponseHeaderValues(stepResponse.headers, provider.token_response_headers);
                        for (const [key, value] of Object.entries(stepValues)) {
                            if (key === '_cookies' && extractedHeaderValues['_cookies']) {
                                extractedHeaderValues['_cookies'] = `${extractedHeaderValues['_cookies']}; ${value}`;
                            } else {
                                extractedHeaderValues[key] = value;
                            }
                        }
                    }
                }
            }

            if ('token' in dynamicCredentials) {
                delete dynamicCredentials['token'];
            }
            if ('refresh_token' in dynamicCredentials) {
                delete dynamicCredentials['refresh_token'];
            }

            if ('assertionOption' in dynamicCredentials) {
                delete dynamicCredentials['assertionOption'];
            }

            const parsedCreds = this.parseRawCredentials(stepResponses[stepResponses.length - 1], 'TWO_STEP', provider) as TwoStepCredentials;

            const RESERVED_CRED_KEYS = new Set(['type', 'token', 'refresh_token', 'expires_at', 'raw']);

            for (const [key, value] of Object.entries(dynamicCredentials)) {
                if (value !== undefined && !preconfiguredFields.has(key)) {
                    parsedCreds[key] = value;
                }
            }
            Object.assign(parsedCreds, ownPreconfiguredValues);
            for (const field of preconfiguredFields) {
                const schema = provider.integration_config?.[field];
                if (parsedCreds[field] === undefined && schema?.optional && !schema.secret) {
                    parsedCreds[field] = integrationConfig![field];
                }
            }

            for (const [key, value] of Object.entries(extractedHeaderValues)) {
                if (!RESERVED_CRED_KEYS.has(key)) {
                    parsedCreds[key] = value;
                }
            }

            return { success: true, error: null, response: parsedCreds };
        } catch (err: any) {
            const errorPayload = stringifyError(err);
            logger.error(`Error fetching TwoStep credentials tokens ${errorPayload}`);
            const error = new NangoError('two_step_credentials_fetch_error', errorPayload);

            return { success: false, error, response: null };
        }
    }

    public async getNewCredentials({
        connection,
        providerConfig,
        provider,
        logCtx,
        refreshGithubAppJwtToken,
        callbackUrl
    }: {
        connection: DBConnectionDecrypted;
        providerConfig: ProviderConfig;
        provider: Provider;
        logCtx: LogContextStateless;
        specifiedTokenName?: string | undefined;
        refreshGithubAppJwtToken?: boolean | undefined;
        callbackUrl?: string | null | undefined;
    }): Promise<
        ServiceResponse<
            | OAuth2Credentials
            | OAuth2ClientCredentials
            | AppCredentials
            | JwtCredentials
            | BillCredentials
            | TwoStepCredentials
            | SignatureCredentials
            | CombinedOauth2AppCredentials
            | AwsSigV4Credentials
        >
    > {
        if (providerClient.shouldUseProviderClient(providerConfig.provider)) {
            const credentials = connection.credentials as OAuth2Credentials;
            if (credentials.config_override?.client_id && credentials.config_override?.client_secret) {
                providerConfig = {
                    ...providerConfig,
                    oauth_client_id: credentials.config_override.client_id,
                    oauth_client_secret: credentials.config_override.client_secret
                };
            }
            const rawCreds = await providerClient.refreshToken(provider as ProviderOAuth2, providerConfig, connection, callbackUrl);
            const parsedCreds = this.parseRawCredentials(rawCreds, 'OAUTH2', provider as ProviderOAuth2) as OAuth2Credentials;

            if (credentials.config_override?.client_id && credentials.config_override?.client_secret) {
                parsedCreds.config_override = {
                    client_id: credentials.config_override.client_id,
                    client_secret: credentials.config_override.client_secret
                };
            }

            return { success: true, error: null, response: parsedCreds };
        } else if (provider.auth_mode === 'OAUTH2_CC') {
            const { client_id, client_secret, client_certificate, client_private_key } = connection.credentials as OAuth2ClientCredentials;
            const {
                success,
                error,
                response: credentials
            } = await this.getOauthClientCredentials({
                provider: provider as ProviderOAuth2,
                client_id,
                client_secret,
                connectionConfig: connection.connection_config,
                logCtx,
                client_certificate,
                client_private_key
            });

            if (!success || !credentials) {
                return { success, error, response: null };
            }

            return { success: true, error: null, response: credentials };
        } else if (provider.auth_mode === 'JWT') {
            const { token, expires_at, type, ...dynamicCredentials } = connection.credentials as JwtCredentials;
            const { type: _, ...cleanDynamicCredentials } = dynamicCredentials;
            const create = jwtClient.createCredentials({
                config: providerConfig.unique_key,
                provider: provider as ProviderJwt,
                dynamicCredentials: cleanDynamicCredentials,
                connectionConfig: connection.connection_config
            });

            if (create.isErr()) {
                return { success: false, error: create.error, response: null };
            }

            return { success: true, error: null, response: create.value };
        } else if (provider.auth_mode === 'APP' || (provider.auth_mode === 'CUSTOM' && connection.credentials.type !== 'OAUTH2')) {
            const create = await this.refreshGithubAppCredentials(provider, providerConfig, connection, logCtx, refreshGithubAppJwtToken);
            if (create.isErr()) {
                return { success: false, error: create.error, response: null };
            }

            return { success: true, error: null, response: create.value };
        } else if (provider.auth_mode === 'BILL') {
            const { username, password, organization_id, dev_key } = connection.credentials as BillCredentials;
            const create = await billClient.createCredentials({
                provider: provider as ProviderBill,
                username,
                password,
                organizationId: organization_id,
                devKey: dev_key
            });

            if (create.isErr()) {
                return { success: false, error: create.error, response: null };
            }

            return { success: true, error: null, response: create.value };
        } else if (provider.auth_mode === 'TWO_STEP') {
            const { token, expires_at, type, raw, ...dynamicCredentials } = connection.credentials as TwoStepCredentials;
            const {
                success,
                error,
                response: credentials
            } = await this.getTwoStepCredentials(
                providerConfig.unique_key,
                provider as ProviderTwoStep,
                dynamicCredentials,
                connection.connection_config,
                true,
                providerConfig.custom
            );

            if (!success || !credentials) {
                return { success, error, response: null };
            }

            return { success: true, error: null, response: credentials };
        } else if (provider.auth_mode === 'SIGNATURE') {
            const { username, password } = connection.credentials as SignatureCredentials;
            const create = signatureClient.createCredentials({
                provider: provider as ProviderSignature,
                username,
                password
            });

            if (create.isErr()) {
                return { success: false, error: create.error, response: null };
            }

            return { success: true, error: null, response: create.value };
        } else if (provider.auth_mode === 'AWS_SIGV4') {
            const settingsResult = awsSigV4Client.getAwsSigV4Settings(providerConfig);
            if (settingsResult.isErr()) {
                return { success: false, error: settingsResult.error, response: null };
            }
            const settings = settingsResult.value;

            const roleArn = (connection.connection_config['role_arn'] as string) || (connection.credentials as AwsSigV4Credentials).role_arn;
            const externalId = (connection.connection_config['external_id'] as string) || (connection.credentials as AwsSigV4Credentials).external_id || null;
            const region =
                (connection.connection_config['region'] as string) || (connection.credentials as AwsSigV4Credentials).region || settings.defaultRegion;

            if (!roleArn) {
                return { success: false, error: new NangoError('missing_aws_sigv4_role_arn'), response: null };
            }
            if (!externalId) {
                return { success: false, error: new NangoError('missing_aws_sigv4_external_id'), response: null };
            }
            if (!region) {
                return { success: false, error: new NangoError('missing_aws_sigv4_region'), response: null };
            }

            const credsResult = await awsSigV4Client.fetchAwsTemporaryCredentials({
                settings,
                input: { roleArn, externalId, region }
            });

            if (credsResult.isErr()) {
                return { success: false, error: credsResult.error, response: null };
            }

            const creds = credsResult.value;

            const refreshed: AwsSigV4Credentials = {
                type: 'AWS_SIGV4',
                raw: {
                    access_key_id: creds.accessKeyId,
                    secret_access_key: creds.secretAccessKey,
                    session_token: creds.sessionToken,
                    expires_at: creds.expiresAt
                },
                role_arn: roleArn,
                region,
                service: settings.service,
                access_key_id: creds.accessKeyId,
                secret_access_key: creds.secretAccessKey,
                session_token: creds.sessionToken,
                expires_at: creds.expiresAt,
                external_id: externalId
            };

            return { success: true, error: null, response: refreshed };
        } else if ((provider as any).auth_mode === 'MCP_OAUTH2_GENERIC') {
            const { success, error, response: creds } = await refreshMcpGenericCredentials({ connection, logCtx });

            return { success, error, response: success ? (creds as OAuth2Credentials) : null };
        } else {
            const {
                success,
                error,
                response: creds
            } = await getFreshOAuth2Credentials({ connection, config: providerConfig, provider: provider as ProviderOAuth2, logCtx });

            return { success, error, response: success ? (creds as OAuth2Credentials) : null };
        }
    }

    async countByAccountId(accountId: number): Promise<number> {
        const res = await db.knex
            .from('_nango_connections')
            .join('_nango_environments', '_nango_environments.id', '_nango_connections.environment_id')
            .join('_nango_accounts', '_nango_accounts.id', '_nango_environments.account_id')
            .where('_nango_accounts.id', accountId)
            .where('_nango_connections.deleted', false)
            .where('_nango_environments.deleted', false)
            .count<{ count: string }>('*')
            .first();

        return Number(res?.count || 0);
    }

    // return the number of connections per account
    async countMetric(): Promise<
        Result<
            {
                accountId: number;
                count: number;
            }[]
        >
    > {
        try {
            const res = await db.readOnly
                .from('_nango_connections')
                .join('_nango_environments', '_nango_connections.environment_id', '_nango_environments.id')
                .select<
                    {
                        accountId: number;
                        count: number;
                    }[]
                >(db.knex.raw(`_nango_environments.account_id as "accountId"`), db.knex.raw(`count(_nango_connections.id) AS "count"`))
                .whereNull('_nango_connections.deleted_at')
                .andWhere('_nango_environments.deleted', false)
                .groupBy('_nango_environments.account_id');

            if (res) {
                return Ok(res);
            }
            return Err(new NangoError('failed_to_get_connections_count'));
        } catch (err) {
            return Err(new NangoError('failed_to_get_connections_count', { error: err }));
        }
    }

    // paginate through all connections
    // yields batches of connections with their associated account and environment
    public async *paginateConnections({
        batchSize = 1000,
        connectionIds
    }: {
        batchSize?: number;
        connectionIds?: number[];
    } = {}): AsyncGenerator<Result<{ connection: DBConnectionAsJSONRow; account: DBTeam; environment: DBEnvironment; cursor: number }[]>> {
        let cursor = 0;

        try {
            while (true) {
                const query = db
                    .readOnly<DBConnection>('_nango_connections')
                    .join('_nango_environments', '_nango_connections.environment_id', '_nango_environments.id')
                    .join('_nango_accounts', '_nango_environments.account_id', '_nango_accounts.id')
                    .select<
                        { connection: DBConnectionAsJSONRow; account: DBTeam; environment: DBEnvironment; cursor: number }[]
                    >(db.knex.raw('row_to_json(_nango_connections.*) as connection'), db.knex.raw('row_to_json(_nango_environments.*) as environment'), db.knex.raw('row_to_json(_nango_accounts.*) as account'), '_nango_connections.id as cursor')
                    .where('_nango_connections.deleted', false)
                    .andWhere('_nango_environments.deleted', false)
                    .orderBy('_nango_connections.id', 'asc')
                    .limit(batchSize);

                if (connectionIds && connectionIds.length > 0) {
                    query.whereIn('_nango_connections.id', connectionIds);
                }

                if (cursor > 0) {
                    query.andWhere('_nango_connections.id', '>', cursor);
                }

                const results = await query;

                if (results.length === 0) break;

                yield Ok(results);

                cursor = results.at(-1)?.cursor ?? cursor;

                if (results.length < batchSize) break;
            }
        } catch (err) {
            yield Err(new NangoError('failed_to_get_connections', { error: err }));
            return;
        }
    }

    async getSoftDeleted({ limit, olderThan }: { limit: number; olderThan: number }): Promise<DBConnection[]> {
        const dateThreshold = new Date();
        dateThreshold.setDate(dateThreshold.getDate() - olderThan);

        return await db.knex
            .select('*')
            .from<DBConnection>(`_nango_connections`)
            .where('deleted', true)
            .andWhere('deleted_at', '<=', dateThreshold.toISOString())
            .limit(limit);
    }

    async hardDelete(id: number, trx: Knex = db.knex): Promise<number> {
        return await trx.from<DBConnection>('_nango_connections').where('id', id).delete();
    }

    async trackExecution(id: number): Promise<Result<void>> {
        try {
            await db.knex.from('_nango_connections').where({ id, deleted_at: null }).update({ last_execution_at: db.knex.fn.now() });
            return Ok(undefined);
        } catch (err: unknown) {
            return Err(new NangoError('failed_to_track_execution', { id, error: err }));
        }
    }
}

function pickDefinedFields(values: Record<string, unknown>, fields: Set<string>): Record<string, unknown> {
    const picked: Record<string, unknown> = {};
    for (const field of fields) {
        if (values[field] !== undefined) {
            picked[field] = values[field];
        }
    }
    return picked;
}

// Names of `integration_config` fields that have a value set on the integration itself (`custom`) —
// these take precedence over anything submitted per-connection. A connection's own value for the field is kept
// as is; the integration's value is only persisted as a fallback for optional, non-secret fields.
export function getPreconfiguredTwoStepFields(provider: ProviderTwoStep, integrationConfig: Record<string, string> | null | undefined): Set<string> {
    if (!integrationConfig || !provider.integration_config) {
        return new Set();
    }

    return new Set(Object.keys(provider.integration_config).filter((field) => Boolean(integrationConfig[field])));
}

export function applyIntegrationConfigToTwoStepCredentials(
    provider: ProviderTwoStep,
    dynamicCredentials: Record<string, any>,
    integrationConfig: Record<string, string> | null | undefined
): Record<string, any> {
    const preconfiguredFields = getPreconfiguredTwoStepFields(provider, integrationConfig);
    if (preconfiguredFields.size === 0) {
        return dynamicCredentials;
    }

    const overrides: Record<string, string> = {};
    for (const field of preconfiguredFields) {
        overrides[field] = integrationConfig![field]!;
    }

    return { ...dynamicCredentials, ...overrides };
}

export function extractResponseHeaderValues(headers: Record<string, any>, entries: string[]): Record<string, string> {
    const result: Record<string, string> = {};
    const cookiePairs: string[] = [];

    for (const headerName of entries) {
        const normalized = headerName.toLowerCase();
        const value = headers[normalized];
        if (!value) {
            continue;
        }

        if (normalized === 'set-cookie') {
            const cookies = Array.isArray(value) ? value : [value];
            for (const cookie of cookies) {
                const [pair] = (cookie as string).split(';');
                if (pair) {
                    const eqIdx = pair.indexOf('=');
                    if (eqIdx > 0) {
                        const cookieName = pair.slice(0, eqIdx).trim();
                        const cookieValue = pair.slice(eqIdx + 1).trim();
                        result[cookieName] = cookieValue;
                        cookiePairs.push(`${cookieName}=${cookieValue}`);
                    }
                }
            }
        } else {
            result[headerName] = Array.isArray(value) ? (value[0] as string) : String(value);
        }
    }

    if (cookiePairs.length > 0) {
        result['_cookies'] = cookiePairs.join('; ');
    }
    return result;
}

function toRetrievedConnection(connectionWithDetails: ConnectionDetails<ConnectionWithoutCredentials>, credentials?: AllAuthCredentials): RetrievedConnection {
    return {
        connection: connectionWithDetails.connection,
        ...(credentials ? { credentials } : {}),
        endUser: connectionWithDetails.endUser,
        activeLogs: connectionWithDetails.activeLogs,
        provider: connectionWithDetails.provider
    };
}

function withoutStoredCredentials(connectionWithDetails: ConnectionDetails<ConnectionWithoutCredentials>): ConnectionDetailsWithoutCredentials {
    const { credentials: _credentials, ...connection } = connectionWithDetails.connection as ConnectionWithoutCredentials & {
        credentials?: AllAuthCredentials;
    };
    return { ...connectionWithDetails, connection };
}

function withoutRefreshTokensFromConnectionDetails<TConnection extends ConnectionWithoutCredentials>(
    connectionWithDetails: ConnectionDetails<TConnection>
): ConnectionDetails<TConnection> {
    return {
        ...connectionWithDetails,
        connection: {
            ...connectionWithDetails.connection,
            connection_config: withoutRefreshTokenProperties(connectionWithDetails.connection.connection_config)
        }
    };
}

function withoutRefreshTokensFromCredentials(credentials: AllAuthCredentials, providerName: string): AllAuthCredentials {
    const filtered = withoutRefreshTokenProperties(credentials);
    const provider = getProvider(providerName);
    if (!provider || provider.auth_mode !== 'TWO_STEP' || !('token_response' in provider) || !provider.token_response.refresh_token || !('raw' in filtered)) {
        return filtered;
    }

    // TWO_STEP retains the token response in raw, and some providers map refresh tokens from names such as `access_token`.
    return {
        ...filtered,
        raw: withoutPropertyAtPath(filtered.raw, provider.token_response.refresh_token.split('.'))
    } as AllAuthCredentials;
}

function withoutRefreshTokenProperties<T>(value: T): T {
    if (Array.isArray(value)) {
        return value.map((item) => withoutRefreshTokenProperties(item)) as T;
    }
    if (!value || typeof value !== 'object' || value instanceof Date) {
        return value;
    }

    return Object.fromEntries(
        Object.entries(value)
            .filter(([key]) => !isRefreshTokenKey(key))
            .map(([key, child]) => [key, withoutRefreshTokenProperties(child)])
    ) as T;
}

/** Removes a property at a provider-defined path without mutating the stored credential response. */
function withoutPropertyAtPath<T>(value: T, path: string[]): T {
    const [key, ...remainingPath] = path;
    // Stop when the provider path cannot traverse further; dates are atomic values and must not be spread into plain objects.
    if (!key || !value || typeof value !== 'object' || value instanceof Date || !(key in value)) {
        return value;
    }

    const copy = (Array.isArray(value) ? [...value] : { ...value }) as Record<string, unknown>;
    if (remainingPath.length === 0) {
        delete copy[key];
    } else {
        copy[key] = withoutPropertyAtPath(copy[key], remainingPath);
    }
    return copy as T;
}

function isRefreshTokenKey(key: string): boolean {
    return key.replace(/[^a-z]/gi, '').toLowerCase() === 'refreshtoken';
}

export default new ConnectionService();
