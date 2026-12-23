import type { ApiEndpoint, ApiError } from '../api.js';
import type { AuditPolicy } from '../audit-trail/event.js';
import type { FunctionReconciliationScope } from '../functions/api.js';
import type { OnEventType } from '../scripts/on-events/api.js';
import type { FunctionSource } from '../syncConfigs/db.js';
import type { CLIDeployFlowConfig, OnEventScriptsByProvider } from './incomingFlow.js';
import type { SyncDeploymentResult } from './index.js';
import type { JSONSchema7 } from 'json-schema';

export type PostDeployConfirmation = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'TODO: audit coverage pending' };
    Method: 'POST';
    Path: '/sync/deploy/confirmation';
    Body: {
        flowConfigs: CLIDeployFlowConfig[];
        onEventScriptsByProvider?: OnEventScriptsByProvider[] | undefined;
        reconcile: boolean;
        debug: boolean;
        /** @deprecated Use reconciliationScope. */
        deployMode?: 'all' | 'single' | 'integration';
        reconciliationScope?: FunctionReconciliationScope | undefined;
        /** @deprecated Use CLIDeployFlowConfig.models_json_schema */
        jsonSchema?: JSONSchema7 | undefined;
        sdkVersion?: string | undefined;
    };
    Error: ApiError<'custom_code_not_enabled'>;
    Success: ScriptDifferences;
}>;

export type DeployErrorCode =
    | 'concurrent_deployment'
    | 'unknown_provider_config'
    | 'invalid_previous_sync_version'
    | 'deploy_script_security_rejected'
    | 'deploy_missing_json_schema_model'
    | 'file_upload_error'
    | 'error_creating_sync_config'
    | 'error_updating_sync_schedule_frequency';

export type PostDeploy = ApiEndpoint<{
    Audit: AuditPolicy<'function', 'deployed', 'environment'>;
    Method: 'POST';
    Path: '/sync/deploy';
    Body: {
        flowConfigs: CLIDeployFlowConfig[];
        onEventScriptsByProvider?: OnEventScriptsByProvider[] | undefined;
        nangoYamlBody: string;
        reconcile: boolean;
        debug: boolean;
        /** @deprecated Use reconciliationScope. */
        deployMode?: 'all' | 'single' | 'integration';
        reconciliationScope?: FunctionReconciliationScope | undefined;
        /** @deprecated Use CLIDeployFlowConfig.models_json_schema */
        jsonSchema?: JSONSchema7 | undefined;
        sdkVersion?: string | undefined;
        source?: FunctionSource | undefined;
    };
    Success: SyncDeploymentResult[];
    Error: ApiError<'legacy_actions_deprecated' | 'custom_code_not_enabled' | DeployErrorCode>;
}>;

export type PostDeployInternal = ApiEndpoint<{
    Audit: { kind: 'no-audit'; reason: 'TODO: audit coverage pending' };
    Method: 'POST';
    Path: '/sync/deploy/internal';
    Querystring: {
        customEnvironment: string;
    };
    Body: {
        flowConfigs: CLIDeployFlowConfig[];
        onEventScriptsByProvider?: OnEventScriptsByProvider[] | undefined;
        nangoYamlBody: string;
        reconcile: boolean;
        debug: boolean;
        /** @deprecated Use reconciliationScope. */
        deployMode?: 'all' | 'single' | 'integration';
        reconciliationScope?: FunctionReconciliationScope | undefined;
        /** @deprecated Use CLIDeployFlowConfig.models_json_schema */
        jsonSchema?: JSONSchema7 | undefined;
        sdkVersion?: string | undefined;
    };
    Error: ApiError<'forbidden' | 'environment_creation_error' | DeployErrorCode>;
    Success: SyncDeploymentResult[];
}>;

export interface SlimSync {
    id?: number; // Can be new
    name: string;
    auto_start: boolean;
    sync_id?: string | null;
    providerConfigKey: string;
    connections?: number;
    enabled?: boolean;
}

export interface SlimAction {
    id?: number; // Can be new
    providerConfigKey: string;
    name: string;
}

export interface SlimOnEventScript {
    providerConfigKey: string;
    name: string;
    event: OnEventType;
}

export interface SyncAndActionDifferences {
    newSyncs: SlimSync[];
    updatedSyncs: SlimSync[];
    deletedSyncs: SlimSync[];
    newActions: SlimAction[];
    updatedActions: SlimAction[];
    deletedActions: SlimAction[];
    deletedModels: string[];
}

export interface ScriptDifferences extends SyncAndActionDifferences {
    newOnEventScripts: SlimOnEventScript[];
    updatedOnEventScripts: SlimOnEventScript[];
    deletedOnEventScripts: SlimOnEventScript[];
}
