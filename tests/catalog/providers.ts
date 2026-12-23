import type { CatalogFunctionManifestEntry, CatalogSync, FlowZeroJson, ParsedNangoAction } from '@nangohq/types';
import type { JSONSchema7 } from 'json-schema';

/**
 * The template catalog every test reads, in place of the one integration-templates writes into packages/shared.
 *
 * integration-templates regenerates the real catalog, renaming and removing templates, so tests that named
 * real templates broke whenever it did. Tests name these instead. Change them only along with the tests that
 * use them: each entry exists for a reason given beside it.
 */

const sdkVersion = '0.72.6';

const noOnEventScripts: FlowZeroJson['onEventScripts'] = { 'post-connection-creation': [], 'pre-connection-deletion': [], 'validate-connection': [] };

/** Where integration-templates uploads a version of a sync or a function: `templates-zero/<provider>/<folder>/<name>/<hash>`. */
function location(provider: string, folder: 'syncs' | 'tools' | 'functions', name: string, hash: string): CatalogSync['location'] {
    const key = `templates-zero/${provider}/${folder}/${name}/${hash.repeat(64)}`;
    return { js: `${key}.cjs`, ts: `${key}.ts` };
}

function sync(sync: Omit<CatalogSync, 'type' | 'sync_type' | 'track_deletes' | 'auto_start' | 'webhookSubscriptions' | 'features'>): CatalogSync {
    return { type: 'sync', sync_type: 'full', track_deletes: false, auto_start: true, webhookSubscriptions: [], features: [], ...sync };
}

function action(action: Omit<ParsedNangoAction, 'type' | 'endpoint' | 'features'>): ParsedNangoAction {
    return { type: 'action', endpoint: null, features: [], ...action };
}

const issue: JSONSchema7 = {
    type: 'object',
    properties: { id: { type: 'string' }, title: { type: 'string' }, state: { type: 'string' } },
    required: ['id', 'title', 'state'],
    additionalProperties: false
};

const github: FlowZeroJson = {
    providerConfigKey: 'github',
    sdkVersion,
    onEventScripts: noOnEventScripts,
    syncs: [
        sync({
            name: 'issues',
            description: 'Issues of the repositories the connection can read.',
            endpoints: [{ method: 'GET', path: '/syncs/issues', group: 'Issues' }],
            runs: 'every hour',
            scopes: ['repo'],
            input: null,
            output: ['GithubIssue'],
            usedModels: ['GithubIssue'],
            version: '1.0.0',
            json_schema: { definitions: { GithubIssue: issue } },
            location: location('github', 'syncs', 'issues', '1')
        })
    ],
    // Legacy actions: the tools catalog serves them, and they deploy as templates.
    actions: [
        action({
            name: 'create-issue',
            description: 'Create an issue in a repository.',
            input: 'ActionInput_github_createissue',
            output: ['ActionOutput_github_createissue'],
            // Scoped, so tests can check that scopes reach each endpoint.
            scopes: ['repo'],
            usedModels: ['ActionInput_github_createissue', 'ActionOutput_github_createissue'],
            version: '1.0.0',
            json_schema: {
                definitions: {
                    // A required string, so tests can send input that is missing it or has the wrong type.
                    ActionInput_github_createissue: {
                        type: 'object',
                        properties: { repo: { type: 'string' }, title: { type: 'string' }, body: { type: 'string' } },
                        required: ['repo', 'title'],
                        additionalProperties: false
                    },
                    ActionOutput_github_createissue: issue
                }
            }
        }),
        action({
            name: 'list-issues',
            description: 'List the open issues of a repository.',
            input: 'ActionInput_github_listissues',
            output: ['ActionOutput_github_listissues'],
            scopes: ['repo'],
            usedModels: ['ActionInput_github_listissues', 'ActionOutput_github_listissues', 'GithubIssue'],
            version: '1.0.0',
            json_schema: {
                definitions: {
                    ActionInput_github_listissues: {
                        type: 'object',
                        properties: { repo: { type: 'string' } },
                        required: ['repo'],
                        additionalProperties: false
                    },
                    ActionOutput_github_listissues: {
                        type: 'object',
                        properties: { issues: { type: 'array', items: { $ref: '#/definitions/GithubIssue' } } },
                        required: ['issues'],
                        additionalProperties: false
                    },
                    GithubIssue: issue
                }
            }
        })
    ]
};

const replicate: FlowZeroJson = {
    providerConfigKey: 'replicate',
    sdkVersion,
    onEventScripts: noOnEventScripts,
    syncs: [],
    // A legacy action beside the native functions, as a provider has while its actions are replaced by tools.
    actions: [
        action({
            name: 'list-models',
            description: 'List public models.',
            input: null,
            output: ['ActionOutput_replicate_listmodels'],
            scopes: [],
            usedModels: ['ActionOutput_replicate_listmodels'],
            version: '1.0.0',
            json_schema: {
                definitions: {
                    ActionOutput_replicate_listmodels: {
                        type: 'object',
                        properties: { models: { type: 'array', items: { type: 'string' } } },
                        required: ['models'],
                        additionalProperties: false
                    }
                }
            }
        })
    ],
    functions: [
        {
            // A native tool: an HTTP trigger without subscriptions.
            type: 'tool',
            name: 'get-model',
            description: 'Get a model by its owner and name.',
            tags: { instructions: 'Pass the model as `owner/name`.', read_only_hint: 'true' },
            trigger: { kind: 'http' },
            requires: { connection: true, outbound: true, invoke: false },
            capabilities: { usesRecords: false, usesOutbound: true, usesCheckpoints: false, usesMetadata: false, usesInvoke: false },
            limits: { concurrency: { perConnection: 'max' } },
            input_schema_ref: '#/definitions/FunctionInput_replicate_getmodel',
            output_schema_ref: '#/definitions/FunctionOutput_replicate_getmodel',
            model_schema_refs: [],
            metadata_schema_ref: null,
            checkpoint_schema_ref: null,
            json_schema: {
                definitions: {
                    FunctionInput_replicate_getmodel: {
                        type: 'object',
                        properties: { modelId: { type: 'string', minLength: 1 } },
                        required: ['modelId'],
                        additionalProperties: false
                    },
                    FunctionOutput_replicate_getmodel: {
                        type: 'object',
                        properties: { id: { type: 'string' }, name: { type: 'string' }, owner: { type: 'string' } },
                        required: ['id', 'name', 'owner'],
                        additionalProperties: false
                    }
                }
            },
            version: '2'.repeat(64),
            location: location('replicate', 'tools', 'get-model', '2')
        },
        {
            // A function that isn't a tool: it runs on webhooks, so it is left out wherever tools are listed.
            type: 'function',
            name: 'prediction-completed',
            description: 'Record a prediction once it completes.',
            trigger: { kind: 'http', subscriptions: ['prediction.completed'] },
            requires: { connection: true, outbound: false, invoke: false },
            capabilities: { usesRecords: false, usesOutbound: false, usesCheckpoints: false, usesMetadata: false, usesInvoke: false },
            limits: { concurrency: { perConnection: 'max' } },
            input_schema_ref: null,
            output_schema_ref: null,
            model_schema_refs: [],
            metadata_schema_ref: null,
            checkpoint_schema_ref: null,
            json_schema: {},
            version: '3'.repeat(64),
            location: location('replicate', 'functions', 'prediction-completed', '3')
        }
    ] satisfies CatalogFunctionManifestEntry[]
};

const settings: JSONSchema7 = {
    type: 'object',
    properties: { timezone: { type: 'string' } },
    required: ['timezone'],
    additionalProperties: false
};

/** A sync and an action sharing a name, which every lookup by name has to tell apart. */
const googleCalendar: FlowZeroJson = {
    providerConfigKey: 'google-calendar',
    sdkVersion,
    onEventScripts: noOnEventScripts,
    syncs: [
        sync({
            name: 'settings',
            description: 'Calendar settings of the connected user.',
            endpoints: [{ method: 'GET', path: '/syncs/settings', group: 'Settings' }],
            runs: 'every day',
            scopes: ['https://www.googleapis.com/auth/calendar.settings.readonly'],
            input: null,
            output: ['GoogleCalendarSettings'],
            usedModels: ['GoogleCalendarSettings'],
            version: '1.0.0',
            json_schema: { definitions: { GoogleCalendarSettings: settings } },
            location: location('google-calendar', 'syncs', 'settings', '4')
        })
    ],
    actions: [
        action({
            name: 'settings',
            description: 'Get the calendar settings of the connected user.',
            input: null,
            output: ['GoogleCalendarSettings'],
            scopes: ['https://www.googleapis.com/auth/calendar.settings.readonly'],
            usedModels: ['GoogleCalendarSettings'],
            version: '1.0.0',
            json_schema: { definitions: { GoogleCalendarSettings: settings } }
        })
    ]
};

export const providers: FlowZeroJson[] = [github, replicate, googleCalendar];

/** Providers that symlink another one in integration-templates: they have its templates, read from its folder. */
export const aliases: Record<string, string> = { 'github-app': 'github' };
