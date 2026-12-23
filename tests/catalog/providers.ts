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

/** An action's input: an object with these string properties, of which `required` must be set. */
function input(properties: string[], required: string[]): JSONSchema7 {
    return { type: 'object', properties: Object.fromEntries(properties.map((name) => [name, { type: 'string' }])), required, additionalProperties: false };
}

const anyObject: JSONSchema7 = { type: 'object' };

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
        }),
        sync({
            name: 'list-files',
            description: 'Files of a repository.',
            endpoints: [{ method: 'GET', path: '/files', group: 'Files' }],
            runs: 'every hour',
            scopes: ['repo'],
            input: null,
            output: ['GithubRepoFile'],
            usedModels: ['GithubRepoFile'],
            version: '1.0.0',
            json_schema: { definitions: { GithubRepoFile: anyObject } },
            location: location('github', 'syncs', 'list-files', '5')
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
        }),
        action({
            name: 'create-or-update-file',
            description: 'Create a file in a repository, or update it.',
            input: 'ActionInput_github_createorupdatefile',
            output: ['ActionOutput_github_createorupdatefile'],
            scopes: ['repo'],
            usedModels: ['ActionInput_github_createorupdatefile', 'ActionOutput_github_createorupdatefile'],
            version: '1.0.0',
            json_schema: {
                definitions: {
                    ActionInput_github_createorupdatefile: input(
                        ['owner', 'repo', 'path', 'message', 'content'],
                        ['owner', 'repo', 'path', 'message', 'content']
                    ),
                    ActionOutput_github_createorupdatefile: anyObject
                }
            }
        }),
        action({
            name: 'add-issue-comment',
            description: 'Comment on an issue.',
            input: 'ActionInput_github_addissuecomment',
            output: ['ActionOutput_github_addissuecomment'],
            scopes: ['repo'],
            usedModels: ['ActionInput_github_addissuecomment', 'ActionOutput_github_addissuecomment'],
            version: '1.0.0',
            json_schema: {
                definitions: {
                    // A required number, so tests can send input with the wrong type.
                    ActionInput_github_addissuecomment: {
                        type: 'object',
                        properties: { owner: { type: 'string' }, repo: { type: 'string' }, issue_number: { type: 'number' }, body: { type: 'string' } },
                        required: ['owner', 'repo', 'issue_number', 'body'],
                        additionalProperties: false
                    },
                    ActionOutput_github_addissuecomment: anyObject
                }
            }
        })
    ]
};

const airtable: FlowZeroJson = {
    providerConfigKey: 'airtable',
    sdkVersion,
    onEventScripts: noOnEventScripts,
    syncs: ['tables', 'bases'].map((name, index) =>
        sync({
            name,
            description: `The ${name} the connection can read.`,
            endpoints: [{ method: 'GET', path: `/syncs/${name}` }],
            runs: 'every day',
            scopes: ['schema.bases:read'],
            input: null,
            output: [name === 'tables' ? 'Table' : 'Base'],
            usedModels: [name === 'tables' ? 'Table' : 'Base'],
            version: '1.0.0',
            json_schema: { definitions: { [name === 'tables' ? 'Table' : 'Base']: anyObject } },
            location: location('airtable', 'syncs', name, String(6 + index))
        })
    ),
    actions: [
        action({
            name: 'batch-create-records',
            description: 'Create records in a table.',
            input: 'ActionInput_airtable_batchcreaterecords',
            output: ['ActionOutput_airtable_batchcreaterecords'],
            scopes: ['data.records:write'],
            usedModels: ['ActionInput_airtable_batchcreaterecords', 'ActionOutput_airtable_batchcreaterecords'],
            version: '1.0.0',
            json_schema: {
                definitions: {
                    ActionInput_airtable_batchcreaterecords: input(['baseId', 'tableId'], ['baseId', 'tableId']),
                    ActionOutput_airtable_batchcreaterecords: anyObject
                }
            }
        })
    ]
};

const aircall: FlowZeroJson = {
    providerConfigKey: 'aircall',
    sdkVersion,
    onEventScripts: noOnEventScripts,
    syncs: [],
    actions: [
        action({
            name: 'create-contact',
            description: 'Create a contact.',
            input: 'ActionInput_aircall_createcontact',
            output: ['ActionOutput_aircall_createcontact'],
            scopes: ['public_api'],
            usedModels: ['ActionInput_aircall_createcontact', 'ActionOutput_aircall_createcontact'],
            version: '1.0.0',
            json_schema: {
                definitions: {
                    ActionInput_aircall_createcontact: input(['first_name', 'last_name'], []),
                    ActionOutput_aircall_createcontact: anyObject
                }
            }
        })
    ]
};

/** A legacy action and a native tool, which an agent session can search beside the deployed actions. */
const slack: FlowZeroJson = {
    providerConfigKey: 'slack',
    sdkVersion,
    onEventScripts: noOnEventScripts,
    syncs: [],
    actions: [
        action({
            name: 'get-channel-info',
            description: 'Get information about a channel.',
            input: 'ActionInput_slack_getchannelinfo',
            output: ['ActionOutput_slack_getchannelinfo'],
            scopes: ['channels:read'],
            usedModels: ['ActionInput_slack_getchannelinfo', 'ActionOutput_slack_getchannelinfo'],
            version: '1.0.0',
            json_schema: {
                definitions: {
                    ActionInput_slack_getchannelinfo: input(['channel'], ['channel']),
                    ActionOutput_slack_getchannelinfo: anyObject
                }
            }
        })
    ],
    functions: [
        {
            type: 'tool',
            name: 'search-messages',
            description: 'Search messages.',
            tags: {},
            trigger: { kind: 'http' },
            requires: { connection: true, outbound: true, invoke: false },
            capabilities: { usesRecords: false, usesOutbound: true, usesCheckpoints: false, usesMetadata: false, usesInvoke: false },
            limits: { concurrency: { perConnection: 'max' } },
            input_schema_ref: '#/definitions/FunctionInput_slack_searchmessages',
            output_schema_ref: '#/definitions/FunctionOutput_slack_searchmessages',
            model_schema_refs: [],
            metadata_schema_ref: null,
            checkpoint_schema_ref: null,
            json_schema: {
                definitions: {
                    FunctionInput_slack_searchmessages: input(['query'], ['query']),
                    FunctionOutput_slack_searchmessages: anyObject
                }
            },
            version: '8'.repeat(64),
            location: location('slack', 'tools', 'search-messages', '8')
        }
    ] satisfies CatalogFunctionManifestEntry[]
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

const googleCalendar: FlowZeroJson = {
    providerConfigKey: 'google-calendar',
    sdkVersion,
    onEventScripts: noOnEventScripts,
    syncs: [
        sync({
            name: 'calendar-events',
            description: 'Events of the calendars the connection can read.',
            endpoints: [],
            runs: 'every hour',
            scopes: ['https://www.googleapis.com/auth/calendar.events.readonly'],
            // A sync with an input model.
            input: 'SyncMetadata_google_calendar_calendarevents',
            output: ['CalendarEvent'],
            usedModels: ['SyncMetadata_google_calendar_calendarevents', 'CalendarEvent'],
            version: '1.0.0',
            json_schema: { definitions: { SyncMetadata_google_calendar_calendarevents: input(['calendarId'], []), CalendarEvent: anyObject } },
            location: location('google-calendar', 'syncs', 'calendar-events', '9')
        }),
        // A sync and an action sharing a name, which every lookup by name has to tell apart.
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
            name: 'add-attendee',
            description: 'Add an attendee to an event.',
            input: 'ActionInput_google_calendar_addattendee',
            output: ['ActionOutput_google_calendar_addattendee'],
            scopes: ['https://www.googleapis.com/auth/calendar.events'],
            usedModels: ['ActionInput_google_calendar_addattendee', 'ActionOutput_google_calendar_addattendee'],
            version: '1.0.0',
            json_schema: {
                definitions: {
                    ActionInput_google_calendar_addattendee: input(['calendarId', 'eventId', 'email'], ['calendarId', 'eventId', 'email']),
                    ActionOutput_google_calendar_addattendee: anyObject
                }
            }
        }),
        action({
            name: 'create-event',
            description: 'Create an event.',
            input: 'ActionInput_google_calendar_createevent',
            output: ['ActionOutput_google_calendar_createevent'],
            scopes: ['https://www.googleapis.com/auth/calendar.events'],
            usedModels: ['ActionInput_google_calendar_createevent', 'ActionOutput_google_calendar_createevent'],
            version: '1.0.0',
            json_schema: {
                definitions: {
                    ActionInput_google_calendar_createevent: input(['calendarId', 'summary', 'start', 'end'], ['calendarId', 'start', 'end']),
                    ActionOutput_google_calendar_createevent: anyObject
                }
            }
        }),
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

export const providers: FlowZeroJson[] = [github, airtable, aircall, googleCalendar, replicate, slack];

/** Providers that symlink another one in integration-templates: they have its templates, read from its folder. */
export const aliases: Record<string, string> = { 'airtable-pat': 'airtable' };
