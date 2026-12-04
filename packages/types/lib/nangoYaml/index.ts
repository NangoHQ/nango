import type { CatalogFunctionManifestEntry } from '../function/catalog.js';
import type { OnEventType } from '../scripts/on-events/api.js';
import type { Feature } from '../syncConfigs/db.js';
import type { JSONSchema7 } from 'json-schema';

export type HTTP_METHOD = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' | 'PROPFIND' | 'REPORT';
/** @deprecated **/
export type SyncTypeLiteral = 'incremental' | 'full';
export type ScriptFileType = 'actions' | 'syncs' | 'on-events' | 'functions' | 'webhooks' | 'post-connection-scripts'; // post-connection-scripts is deprecated
export type ScriptTypeLiteral = 'action' | 'sync' | 'on-event';

// --------------
// YAML V1
// --------------
export interface NangoYamlV1 {
    integrations: Record<string, Record<string, NangoYamlV1Integration>>;
    models: NangoYamlModel;
}
export interface NangoYamlV1Integration {
    type?: ScriptTypeLiteral;
    returns?: string | string[];
    description?: string;
    runs?: string;
    track_deletes?: boolean;
    auto_start?: boolean;
    version?: string;
}

// --------------
// YAML V2
// --------------
export interface NangoYamlV2 {
    integrations: Record<string, NangoYamlV2Integration>;
    models: NangoYamlModel;
}
export interface NangoYamlV2Endpoint {
    method?: HTTP_METHOD;
    path: string;
    group?: string | undefined;
}
export interface NangoYamlV2Integration {
    provider?: string;
    syncs?: Record<string, NangoYamlV2IntegrationSync>;
    actions?: Record<string, NangoYamlV2IntegrationAction>;
    'on-events'?: Record<string, string[]>;
    /**
     * @deprecated
     */
    'post-connection-scripts'?: string[];
}
export interface NangoYamlV2IntegrationSync {
    endpoint: string | string[] | NangoYamlV2Endpoint | NangoYamlV2Endpoint[];
    output: string | string[];
    description?: string;
    sync_type?: SyncTypeLiteral;
    track_deletes?: boolean;
    auto_start?: boolean;
    runs: string;
    scopes?: string | string[];
    input?: string;
    'webhook-subscriptions'?: string | string[];
    version?: string;
}
export interface NangoYamlV2IntegrationAction {
    endpoint: string | NangoYamlV2Endpoint;
    output?: string | string[];
    description?: string;
    scopes?: string | string[];
    input?: string;
    version?: string;
}

// ---- Model
// Eslint disabled because it's the only way to make circular ref works
// eslint-disable-next-line @typescript-eslint/consistent-indexed-object-style
export interface NangoYamlModel {
    [key: string]: NangoYamlModelFields;
}

export interface NangoYamlModelFields {
    [key: string]: NangoYamlModelField;
}
export type NangoYamlModelField = boolean | number | string | null | string[] | NangoYamlModelFields;

// Mixed
export type NangoYaml = NangoYamlV1 | NangoYamlV2;

// -------------- Parsed
export interface NangoYamlParsed {
    yamlVersion: 'v1' | 'v2';
    integrations: NangoYamlParsedIntegration[];
    models: Map<string, NangoModel>;
}

export interface NangoYamlParsedIntegration {
    providerConfigKey: string;
    syncs: ParsedNangoSync[];
    actions: ParsedNangoAction[];
    onEventScripts: Record<OnEventType, string[]>;
    /**
     * @deprecated
     */
    postConnectionScripts?: string[];
}

export interface ParsedNangoSync {
    name: string;
    type: 'sync';
    endpoints: NangoSyncEndpointV2[];
    description: string;
    /** @deprecated **/
    sync_type: SyncTypeLiteral;
    track_deletes: boolean;
    auto_start: boolean;
    runs: string;
    scopes: string[];
    input: string | null;
    output: string[] | null;
    usedModels: string[];
    webhookSubscriptions: string[];
    version: string;
    // TODO: make non-optional when nango-yaml is fully removed
    json_schema?: JSONSchema7 | undefined;
    features?: Feature[] | undefined;
}

export interface ParsedNangoAction {
    name: string;
    type: 'action';
    description: string;
    input: string | null;
    output: string[] | null;
    endpoint: NangoSyncEndpointV2 | null;
    scopes: string[];
    usedModels: string[];
    version: string;
    // TODO: make non-optional when nango-yaml is fully removed
    json_schema?: JSONSchema7 | undefined;
    features?: Feature[] | undefined;
}

export type LayoutMode = 'root' | 'nested';

// TODO: delete when fully replaced by json-schema
export interface NangoModel {
    name: string;
    description?: string | undefined;
    fields: NangoModelField[];
    isAnon?: boolean | undefined;
}

// TODO: delete when fully replaced by json-schema
export interface NangoModelField {
    name: string;
    value: string | number | boolean | null | NangoModelField[];
    description?: string | undefined;
    dynamic?: boolean | undefined;
    tsType?: boolean | undefined;
    model?: boolean | undefined;
    array?: boolean | undefined;
    union?: boolean | undefined;
    optional?: boolean | undefined;
}

export type NangoSyncEndpointOld = Partial<Record<HTTP_METHOD, string | undefined>>;

export interface NangoSyncEndpointV2 {
    method: HTTP_METHOD;
    path: string;
    group?: string | null | undefined;
}

// --- Flows Yaml is a modified nango.yaml
export interface FlowsYaml {
    integrations: Record<string, NangoYamlV2Integration & { models: NangoYamlModel }>;
}

/** Where a catalog template's files are: object keys from the root of the templates store (`templates-zero/...`). */
export interface CatalogFileLocation {
    /** Compiled code (`.cjs`). */
    js: string;
    /** TypeScript source (`.ts`). */
    ts: string;
}

/**
 * A sync in the catalog. integration-templates stores each version of a sync's files under its own write-once keys
 * (`templates-zero/<provider>/syncs/<name>/<hash>.cjs` and `.ts`) and writes them in `location`, so the files always
 * match the catalog they're read with. Catalogs written before that have no `location`: their syncs' files are the
 * unversioned ones in the provider's folder.
 */
export type CatalogSync = ParsedNangoSync & {
    location?: CatalogFileLocation | undefined;
};

// --- flows.zero.json is a parsed nango.yaml
export type FlowZeroJson = Omit<NangoYamlParsedIntegration, 'syncs'> & {
    syncs: CatalogSync[];
    functions?: CatalogFunctionManifestEntry[];
    jsonSchema?: JSONSchema7;
    sdkVersion: string;
    // Set when this integration symlinks to a canonical templates-repo folder (e.g. `quickbooks-sandbox` → `quickbooks`).
    symLinkTargetName?: string;
};
export type FlowsZeroJson = FlowZeroJson[];

// --- catalog.json: the same catalog as flows.zero.json, split per provider (written by integration-templates)
export interface CatalogIndexProvider {
    /** Path of the provider's definitions (a FlowZeroJson without `symLinkTargetName`), relative to catalog.json's folder. */
    file: string;
    /** sha256 of the file's bytes. */
    sha256: string;
    /** `functions` counts every entry in `functions`; `tools` only those that are tools (HTTP trigger without subscriptions). */
    counts: { actions: number; syncs: number; functions: number; tools: number };
}
/** A provider that symlinks another one in integration-templates. It has no file of its own. */
export interface CatalogIndexAlias {
    aliasOf: string;
}
export interface CatalogIndex {
    formatVersion: 1;
    providers: Record<string, CatalogIndexProvider | CatalogIndexAlias>;
}
