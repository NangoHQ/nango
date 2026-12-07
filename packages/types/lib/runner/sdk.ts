import type { LogLevel } from '../logs/messages.js';
import type { IntegrationConfigForProxy } from '../proxy/api.js';
import type { DBSyncConfig } from '../syncConfigs/db.js';
import type { DBTeam } from '../team/db.js';
import type { RunnerFlags } from './index.js';
import type { AxiosError, AxiosInterceptorManager, AxiosRequestConfig, AxiosResponse } from 'axios';

export interface SdkLogger {
    level: LogLevel | 'off';
}

/**
 * Asks the runner to store a tool result itself, so a large one never crosses jobs and the orchestrator.
 * A result up to `inlineMaxBytes` is returned as is. A larger one, up to `maxBytes`, is stored under `recordId`.
 */
// Types rather than interfaces, so they are assignable to the JSON that orchestrator task args must be.
export type AgentSessionStoreResult = {
    recordId: string;
    toolName: string;
    inlineMaxBytes: number;
    maxBytes: number;
};

/** The agent session a task runs for, as orchestrator task args carry it. */
export type AgentSessionTask = {
    id: string;
    storeResult?: AgentSessionStoreResult;
};

/** The agent session a script runs for. `input` is the stored result query code reads as its input. */
export type AgentSessionProps = AgentSessionTask & {
    input?: { recordId: string };
};

export type ConflictResolutionMode = 'IN_MEMORY' | 'DISTRIBUTED';

export type ScriptType = 'function' | 'sync' | 'action' | 'webhook' | 'on-event';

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

export interface UserLogParameters {
    level?: 'info' | 'debug' | 'error' | 'warn' | 'http' | 'verbose' | 'silly';
}

export interface TelemetryBag extends Record<string, number> {
    customLogs: number;
    proxyCalls: number;
    durationMs: number;
    memoryGb: number;
}

export type FunctionRuntime = 'runner' | 'lambda';
