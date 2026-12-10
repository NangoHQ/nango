import type { CheckpointRange } from '../checkpoint/types.js';
import type { IntegrationConfigForProxy } from '../proxy/api.js';
import type { DBSyncConfig } from '../syncConfigs/db.js';
import type { DBTeam } from '../team/db.js';
import type { SdkLogger } from './logging.js';
import type { AxiosError, AxiosInterceptorManager, AxiosRequestConfig, AxiosResponse } from 'axios';

export type ConflictResolutionMode = 'IN_MEMORY' | 'DISTRIBUTED';

export type ScriptType = 'function' | 'sync' | 'action' | 'webhook' | 'on-event';

export interface RunnerOutputError {
    type: string;
    payload: Record<string, unknown> | unknown[];
    /**
     * @deprecated useless now
     */
    status: number;
    additional_properties?: Record<string, unknown> | undefined;
}

export interface RunnerOutput {
    output: unknown;
    telemetryBag: TelemetryBag;
    checkpoints?: CheckpointRange | undefined;
}

export interface RunnerFlags {
    validateActionInput: boolean;
    validateActionOutput: boolean;
    validateSyncRecords: boolean;
    validateSyncMetadata: boolean;
    exportRunnerTelemetry: boolean;
}

export interface TelemetryBag extends Record<string, number> {
    customLogs: number;
    proxyCalls: number;
    durationMs: number;
    memoryGb: number;
}

export interface AgentSessionProps {
    id: string;
    /** The stored result query code reads as its input. */
    input?: { recordId: string };
}

export interface NangoProps {
    scriptType: ScriptType;
    execMode?: 'module' | 'transform' | undefined;
    host?: string;
    secretKey?: string | undefined;
    /** Present when jobs minted a task capability token for this run. */
    taskAuthToken?: string | undefined;
    team: Pick<DBTeam, 'id' | 'name'>;
    connectionId: string;
    environmentId: number;
    environmentName: string;
    activityLogId: string;
    providerConfigKey: string;
    provider: string;
    lastSyncDate?: Date;
    syncId?: string | undefined;
    syncVariant?: string | undefined;
    variant?: string | undefined;
    nangoConnectionId: number;
    syncJobId?: number | undefined;
    track_deletes?: boolean;
    emptyCache?: boolean;
    attributes?: object | undefined;
    abortSignal?: AbortSignal;
    syncConfig: DBSyncConfig;
    runnerFlags: RunnerFlags;
    logger: SdkLogger;
    /**
     * @deprecated not used
     */
    debug: boolean;
    startedAt: Date;
    endUser: { id: number; endUserId: string | null; orgId: string | null } | null;
    heartbeatTimeoutSecs?: number | undefined;
    lifecycle?:
        | {
              interruptAfterMs: number;
              killAfterMs: number;
          }
        | undefined;
    isCLI?: boolean | undefined;
    integrationConfig?: IntegrationConfigForProxy;
    agentSession?: AgentSessionProps | undefined;

    axios?: {
        request?: AxiosInterceptorManager<AxiosRequestConfig>;
        response?: {
            onFulfilled: (value: AxiosResponse) => AxiosResponse | Promise<AxiosResponse>;
            onRejected: (value: unknown) => AxiosError | Promise<AxiosError>;
        };
    };
}
