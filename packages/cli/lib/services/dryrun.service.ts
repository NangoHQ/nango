import { Buffer } from 'buffer';
import * as crypto from 'crypto';
import { createRequire } from 'module';
import fs from 'node:fs';
import path from 'node:path';
import * as vm from 'node:vm';
import * as url from 'url';

import { AxiosError } from 'axios';
import chalk from 'chalk';
import inquirer from 'inquirer';
import { serializeError } from 'serialize-error';
import * as unzipper from 'unzipper';
import * as zod from 'zod';

import { BASE_VARIANT } from '@nangohq/runner-sdk';
import { ActionError, InvalidActionInputSDKError, InvalidActionOutputSDKError, SDKError } from '@nangohq/runner-sdk/errors';
import { validateCheckpoint, validateData } from '@nangohq/runner-sdk/host';

import * as nangoScript from '../sdkScripts.js';
import { getConfig, getConnection, parseSecretKey, printDebug, resolveHostport } from '../utils.js';
import { displayValidationError } from '../utils/errors.js';
import { Err, Ok } from '../utils/result.js';
import { parseIntegrationDefinitions } from '../zeroYaml/definitions.js';
import { tsToJsPath } from '../zeroYaml/project-path.js';
import { ReadableError } from '../zeroYaml/utils.js';
import { installBotbuilderZodCompat } from './botbuilderZod.js';
import { DiagnosticsMonitor, formatDiagnostics } from './diagnostics-monitor.service.js';
import { ResponseCollector } from './response-collector.service.js';
import { createFunctionCLI, NangoActionCLI, NangoSyncCLI } from './sdk.js';

import type { GlobalOptions } from '../types.js';
import type { FunctionConfig } from '../zeroYaml/definitions.js';
import type { RecordedTrigger } from './response-collector.service.js';
import type {
    Checkpoint,
    DBSyncConfig,
    FunctionCapabilities,
    FunctionTriggerDefinition,
    HttpRequest,
    Metadata,
    NangoProps,
    ParsedNangoAction,
    ParsedNangoSync,
    Result,
    ScriptFileType,
    SdkLogger
} from '@nangohq/types';
import type { AxiosResponse } from 'axios';

interface RunArgs extends GlobalOptions {
    sync: string;
    connectionId?: string;
    lastSyncDate?: string;
    useServerLastSyncDate?: boolean;
    input?: string;
    triggerHttp?: string;
    metadata?: string;
    checkpoint?: string;
    optionalEnvironment?: string;
    optionalProviderConfigKey?: string;
    saveResponses?: boolean;
    variant?: string;
    diagnostics?: boolean;
}

const require = createRequire(import.meta.url);

const httpTriggerSchema = zod
    .object({
        method: zod.enum(['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'PROPFIND', 'REPORT']).default('POST'),
        path: zod.string().startsWith('/').default('/'),
        headers: zod
            .record(zod.string(), zod.string())
            .default({})
            .transform((headers) => Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]))),
        query: zod.record(zod.string(), zod.string()).default({}),
        body: zod.json().default(null),
        subscriptions: zod.array(zod.string()).optional()
    })
    .strict();

/**
 * To avoid pre-installing too much things we dynamically load package inside local package.json
 */
async function loadDynamicModule(moduleName: string) {
    try {
        // Resolve module path from user's working directory
        const modulePath = require.resolve(moduleName, { paths: [process.cwd()] });
        if (moduleName === 'botbuilder') {
            installBotbuilderZodCompat(modulePath);
        }

        // Convert to file URL for dynamic import()
        const moduleUrl = url.pathToFileURL(modulePath).href;

        // Dynamically import the module
        return await import(moduleUrl);
    } catch {
        return null;
    }
}

export class DryRunService {
    fullPath: string;
    validation: boolean;
    environment?: string;
    returnOutput?: boolean;

    constructor({
        environment,
        returnOutput = false,
        fullPath,
        validation
    }: {
        environment?: string;
        returnOutput?: boolean;
        fullPath: string;
        validation: boolean;
    }) {
        this.fullPath = fullPath;
        this.validation = validation;
        if (environment) {
            this.environment = environment;
        }

        this.returnOutput = returnOutput;
    }

    public async run(options: RunArgs, debug = false): Promise<Result<string | undefined>> {
        let syncName = '';
        let connectionId, suppliedLastSyncDate, actionInput, rawStubbedMetadata, rawStubbedCheckpoint, variant;

        const environment = options.optionalEnvironment || this.environment;

        if (!environment) {
            const message = 'Environment is required';
            console.log(chalk.red(message));
            return Err(message);
        }

        await parseSecretKey(environment, debug);

        if (debug) {
            printDebug(`NANGO_HOSTPORT is set to ${resolveHostport()}`);
        }

        if (Object.keys(options).length > 0) {
            ({
                sync: syncName,
                variant,
                connectionId,
                lastSyncDate: suppliedLastSyncDate,
                input: actionInput,
                metadata: rawStubbedMetadata,
                checkpoint: rawStubbedCheckpoint
            } = options);
        }

        if (!syncName) {
            const message = 'Sync name is required';
            console.log(chalk.red(message));
            return Err(message);
        }

        if (!variant) {
            variant = BASE_VARIANT;
        }

        const def = await parseIntegrationDefinitions({ fullPath: this.fullPath, debug });
        if (def.isErr()) {
            const message = def.error instanceof ReadableError ? def.error.toText() : def.error.message;
            console.log('');
            console.log(def.error instanceof ReadableError ? message : chalk.red(message));
            return Err(message);
        }
        const parsed = def.value;

        if (options.optionalProviderConfigKey && !parsed.integrations.some((inte) => inte.providerConfigKey === options.optionalProviderConfigKey)) {
            const message = `Integration "${options.optionalProviderConfigKey}" does not exist`;
            console.log(chalk.red(message));
            return Err(message);
        }

        let providerConfigKey: string | undefined;
        let isOnEventScript = false;

        // Find the appropriate script to run
        let scriptInfo: ParsedNangoSync | ParsedNangoAction | undefined;
        let functionInfo: FunctionConfig | undefined;
        for (const integration of parsed.integrations) {
            if (options.optionalProviderConfigKey && integration.providerConfigKey !== options.optionalProviderConfigKey) {
                continue;
            }

            // Priority for syncs and actions
            for (const script of [...integration.syncs, ...integration.actions]) {
                if (script.name !== syncName) {
                    continue;
                }
                if (scriptInfo || functionInfo) {
                    const message = `Multiple integrations contain a script named "${syncName}". Please use "--integration-id"`;
                    console.log(chalk.red(message));
                    return Err(message);
                }
                scriptInfo = script;
                providerConfigKey = integration.providerConfigKey;
            }

            for (const fn of parsed.functions ?? []) {
                if (fn.integrationId !== integration.providerConfigKey || fn.name !== syncName) {
                    continue;
                }
                if (scriptInfo || functionInfo) {
                    const message = `Multiple integrations contain a script named "${syncName}". Please use "--integration-id"`;
                    console.log(chalk.red(message));
                    return Err(message);
                }
                functionInfo = fn;
                providerConfigKey = fn.integrationId;
            }

            // If nothing matched, this could still be an on-event script.
            if (!scriptInfo && !functionInfo) {
                for (const script of Object.values(integration.onEventScripts).flat()) {
                    if (script !== syncName) {
                        continue;
                    }
                    if (isOnEventScript) {
                        const message = `Multiple integrations contain a post connection script named "${syncName}". Please use "--integration-id"`;
                        console.log(chalk.red(message));
                        return Err(message);
                    }
                    isOnEventScript = true;
                    providerConfigKey = integration.providerConfigKey;
                }
            }
        }

        if ((!scriptInfo && !functionInfo && !isOnEventScript) || !providerConfigKey) {
            const message = `No script matched "${syncName}"${options.optionalProviderConfigKey ? ` for integration "${options.optionalProviderConfigKey}"` : ''}`;
            console.log(chalk.red(message));
            return Err(message);
        }

        if (debug && scriptInfo) {
            printDebug(`Found integration ${providerConfigKey}, ${scriptInfo.type} ${scriptInfo.name} `);
        }
        if (debug && functionInfo) {
            printDebug(`Found integration ${providerConfigKey}, function ${functionInfo.name} `);
        }

        const requiresConnection = functionInfo?.requires?.connection !== false;
        if (requiresConnection && !connectionId) {
            const message = 'Connection id is required';
            console.log(chalk.red(message));
            return Err(message);
        }

        const nangoConnectionRes = requiresConnection
            ? await getConnection(
                  providerConfigKey,
                  connectionId!,
                  {
                      'Nango-Is-Sync': true,
                      'Nango-Is-Dry-Run': true
                  },
                  debug
              )
            : Ok({ id: -1, connection_id: '', provider_config_key: providerConfigKey });
        if (nangoConnectionRes.isErr()) {
            console.log(chalk.red(nangoConnectionRes.error.message));
            return Err(nangoConnectionRes.error);
        }
        const nangoConnection = nangoConnectionRes.value;
        if (!nangoConnection) {
            const message = 'Connection not found';
            console.log(chalk.red(message));
            return Err(message);
        }

        if (debug) {
            printDebug(`Connection found with ${JSON.stringify(nangoConnection, null, 2)}`);
        }

        const resConfig = await getConfig(providerConfigKey, debug);
        if (resConfig.isErr()) {
            console.log(chalk.red(resConfig.error.message));
            return Err(resConfig.error);
        }
        if (!resConfig.value.data) {
            return Err(`Integration "${providerConfigKey}" config is empty`);
        }

        const { provider } = resConfig.value.data;
        if (debug) {
            printDebug(`Provider found: ${provider}`);
        }

        if (resolveHostport().endsWith('.nango.dev')) {
            process.env['NANGO_CLOUD'] = 'true';
        }

        let lastSyncDate = null;

        if (suppliedLastSyncDate) {
            if (debug) {
                printDebug(`Last sync date supplied as ${suppliedLastSyncDate}`);
            }
            lastSyncDate = new Date(suppliedLastSyncDate);
        }

        let type: ScriptFileType = 'syncs';
        if (scriptInfo?.type === 'action') {
            type = 'actions';
        } else if (functionInfo) {
            type = 'functions';
        } else if (isOnEventScript) {
            type = 'on-events';
        }

        let stubbedMetadata: Metadata | undefined = undefined;
        let normalizedInput;
        let httpRequest: HttpRequest | undefined;
        let httpSubscriptions: string[] | undefined;

        if (options.triggerHttp !== undefined) {
            if (actionInput !== undefined) {
                const message = 'Use either --trigger-http or --input';
                console.log(chalk.red(message));
                return Err(message);
            }
            if (functionInfo?.trigger.kind !== 'http') {
                const message = '--trigger-http is only supported for functions with an HTTP trigger';
                console.log(chalk.red(message));
                return Err(message);
            }

            const result = parseJsonArg(options.triggerHttp, 'trigger-http');
            if (!result.ok) {
                console.log(chalk.red(result.message));
                return Err(result.message);
            }
            const parsedRequest = httpTriggerSchema.safeParse(result.value);
            if (!parsedRequest.success) {
                const message = `Invalid --trigger-http: ${parsedRequest.error.message}`;
                console.log(chalk.red(message));
                return Err(message);
            }
            const { subscriptions, ...request } = parsedRequest.data;
            httpRequest = request;
            httpSubscriptions = subscriptions;
            normalizedInput = httpRequest.body;
        }

        if (actionInput !== undefined && functionInfo?.trigger.kind === 'schedule') {
            const message = '--input is not supported for functions with a schedule trigger';
            console.log(chalk.red(message));
            return Err(message);
        }

        if (actionInput) {
            const result = parseJsonArg(actionInput, 'input');
            if (!result.ok) {
                console.log(chalk.red(result.message));
                return Err(result.message);
            }
            normalizedInput = result.value;
        }

        if (rawStubbedMetadata) {
            const result = parseJsonArg(rawStubbedMetadata, 'metadata');
            if (!result.ok) {
                console.log(chalk.red(result.message));
                return Err(result.message);
            }
            stubbedMetadata = result.value;
        }

        let stubbedCheckpoint: Checkpoint | undefined = undefined;

        if (rawStubbedCheckpoint) {
            const result = parseJsonArg(rawStubbedCheckpoint, 'checkpoint');
            if (!result.ok) {
                console.log(chalk.red(result.message));
                return Err(result.message);
            }
            try {
                stubbedCheckpoint = validateCheckpoint(result.value);
            } catch (err) {
                const message = err instanceof Error ? err.message : 'Invalid checkpoint';
                console.log(chalk.red(message));
                return Err(message);
            }
        }

        const responseCollector = new ResponseCollector();

        try {
            const syncConfig: DBSyncConfig = {
                id: -1,
                sync_name: syncName,
                file_location: '',
                models: functionInfo?.model_schema_refs?.map((ref) => ref.replace('#/definitions/', '')) || scriptInfo?.output || [],
                model_schema: null,
                input: functionInfo?.input_schema_ref?.replace('#/definitions/', '') || scriptInfo?.input || null,
                track_deletes: false,
                type: scriptInfo?.type || 'sync',
                active: true,
                auto_start: false,
                enabled: true,
                environment_id: 1,
                nango_config_id: 1,
                runs: '',
                webhook_subscriptions: [],
                models_json_schema: functionInfo?.json_schema || scriptInfo?.json_schema || null,
                created_at: new Date(),
                updated_at: new Date(),
                attributes: {},
                source: 'repo',
                metadata: {},
                sdk_version: null,
                features: [],
                sync_type: lastSyncDate ? 'incremental' : 'full',
                version: '0.0.1'
            };
            const sdkLogger: SdkLogger = { level: 'debug' };
            if (debug) {
                printDebug(`Nango logger.level is set to '${sdkLogger.level}'`);
            }
            const nangoProps: NangoProps = {
                isCLI: true,
                scriptType: functionInfo ? 'function' : scriptInfo?.type || 'sync',
                host: resolveHostport(),
                connectionId: nangoConnection.connection_id,
                environmentId: -1,
                environmentName: environment,
                providerConfigKey: nangoConnection.provider_config_key,
                activityLogId: '',
                provider,
                secretKey: process.env['NANGO_SECRET_KEY'] || '',
                nangoConnectionId: nangoConnection.id,
                syncId: 'dryrun-sync',
                lastSyncDate: lastSyncDate as Date,
                syncConfig,
                syncVariant: variant,
                variant,
                debug,
                team: { id: 1, name: 'team' },
                logger: sdkLogger,
                runnerFlags: {
                    validateActionInput: this.validation, // irrelevant for cli
                    validateActionOutput: this.validation, // irrelevant for cli
                    validateSyncRecords: this.validation,
                    validateSyncMetadata: false,
                    exportRunnerTelemetry: false // irrelevant for cli
                },
                startedAt: new Date(),
                endUser: null,
                heartbeatTimeoutSecs: 30
            };
            if (options.saveResponses) {
                nangoProps.axios = {
                    response: {
                        onFulfilled: (response: AxiosResponse) => responseCollector.onAxiosRequestFulfilled(response, nangoConnection.connection_id),
                        onRejected: (error: unknown) => responseCollector.onAxiosRequestRejected(error)
                    }
                };
            }

            const results = await this.runScript({
                syncName,
                nangoProps,
                loadLocation: this.fullPath,
                ...(functionInfo && { filePath: functionInfo.filePath }),
                ...(functionInfo && { functionCapabilities: functionInfo.capabilities, functionTrigger: functionInfo.trigger }),
                ...(functionInfo && { functionOutputSchemaRef: functionInfo.output_schema_ref }),
                input: normalizedInput,
                ...(httpRequest && { httpRequest }),
                ...(httpSubscriptions !== undefined && { httpSubscriptions }),
                stubbedMetadata,
                stubbedCheckpoint,
                ...(options.diagnostics && { diagnostics: options.diagnostics })
            });

            if (results.error) {
                const err = results.error;
                console.error(chalk.red('An error occurred during execution'));
                if (err instanceof SDKError || err.type === 'invalid_sync_record') {
                    console.error(chalk.red(err.message), chalk.gray(`(${err.code})`));
                    if (err.code === 'invalid_action_output' || err.code === 'invalid_action_input' || err.type === 'invalid_sync_record') {
                        displayValidationError(err.payload);
                        return Err(err.message);
                    }

                    console.error(JSON.stringify(err.payload, null, 2));
                    return Err(err.message);
                }

                console.error(err instanceof Error ? JSON.stringify(err, ['name', 'message'], 2) : JSON.stringify(err, null, 2));
                return Err(err instanceof Error ? err.message : JSON.stringify(err));
            }

            const resultOutput = [];
            if (type === 'actions' || type === 'functions') {
                if (!results.response || (type === 'functions' && results.response.output === undefined)) {
                    console.log(chalk.gray('no output'));
                    resultOutput.push(chalk.gray('no output'));
                } else {
                    console.log(JSON.stringify(results.response.output, null, 2));
                    resultOutput.push(JSON.stringify(results.response, null, 2));
                }
            }

            const nangoInstance = results.response?.nango;
            if (nangoInstance instanceof NangoSyncCLI) {
                const logMessages = nangoInstance.logMessages;
                if (logMessages && logMessages.messages.length > 0) {
                    const messages = logMessages.messages;
                    let index = 0;
                    const batchCount = 10;

                    const displayBatch = () => {
                        for (let i = 0; i < batchCount && index < messages.length; i++, index++) {
                            const logs = messages[index];
                            console.log(chalk.yellow(JSON.stringify(logs, null, 2)));
                            resultOutput.push(JSON.stringify(logs, null, 2));
                        }
                    };

                    console.log(chalk.yellow(`The dry run would produce the following results: ${JSON.stringify(logMessages.counts, null, 2)}`));
                    resultOutput.push(`The dry run would produce the following results: ${JSON.stringify(logMessages.counts, null, 2)}`);
                    console.log(chalk.yellow('The following log messages were generated:'));
                    resultOutput.push('The following log messages were generated:');

                    displayBatch();

                    while (index < messages.length) {
                        const remaining = messages.length - index;
                        const { confirmation } = options.autoConfirm
                            ? { confirmation: true }
                            : await inquirer.prompt([
                                  {
                                      type: 'confirm',
                                      name: 'confirmation',
                                      message: `There are ${remaining} log messages remaining. Would you like to see the next 10 log messages?`
                                  }
                              ]);
                        if (confirmation) {
                            displayBatch();
                        } else {
                            break;
                        }
                    }
                }

                if (options.saveResponses) {
                    for (const model of syncConfig.models) {
                        const modelFullName = nangoInstance.modelFullName(model);
                        responseCollector.addBatchSave(modelFullName, nangoInstance.rawSaveOutput.get(modelFullName) || []);
                        responseCollector.addBatchDelete(modelFullName, nangoInstance.rawDeleteOutput.get(modelFullName) || []);
                    }
                }
            }

            if (options.saveResponses) {
                const testFilePath = `${this.fullPath}/${providerConfigKey}/tests/${syncName}.test.json`;
                responseCollector.saveUnifiedMock({
                    filePath: testFilePath,
                    input: normalizedInput,
                    output: results.response?.output,
                    ...(httpRequest && { triggerHttp: httpRequest }),
                    ...(functionInfo && { trigger: results.response?.trigger, stubbedCheckpoint, variant }),
                    stubbedMetadata: stubbedMetadata
                });
                console.log(chalk.green(`\n✅ Mocks saved to ${testFilePath}`));
            }

            if (this.returnOutput) {
                return Ok(resultOutput.join('\n'));
            }

            return Ok(undefined);
        } catch (err) {
            return Err(err instanceof Error ? err : new Error('Dry run failed'));
        }
    }

    async runScript({
        syncName,
        nangoProps,
        loadLocation,
        filePath,
        functionCapabilities,
        functionTrigger,
        functionOutputSchemaRef,
        input,
        httpRequest,
        httpSubscriptions,
        stubbedMetadata,
        stubbedCheckpoint,
        diagnostics
    }: {
        syncName: string;
        nangoProps: NangoProps;
        loadLocation: string;
        filePath?: string;
        functionCapabilities?: FunctionCapabilities;
        functionTrigger?: FunctionTriggerDefinition;
        functionOutputSchemaRef?: string | null;
        input: HttpRequest['body'] | undefined;
        httpRequest?: HttpRequest;
        httpSubscriptions?: string[];
        stubbedMetadata: Metadata | undefined;
        stubbedCheckpoint: Checkpoint | undefined;
        diagnostics?: boolean;
    }): Promise<
        | { success: false; error: any; response: null }
        | { success: true; error: null; response: { output: any; nango: NangoSyncCLI | NangoActionCLI; trigger?: RecordedTrigger } }
    > {
        const drs = new DryRunService({
            environment: nangoProps.environmentName,
            returnOutput: true,
            fullPath: this.fullPath,
            validation: this.validation
        });
        const nango =
            nangoProps.scriptType === 'sync' ||
            nangoProps.scriptType === 'webhook' ||
            (nangoProps.scriptType === 'function' && functionCapabilities?.usesRecords)
                ? new NangoSyncCLI(nangoProps, { dryRunService: drs, stubbedMetadata, stubbedCheckpoint })
                : new NangoActionCLI(nangoProps, { dryRunService: drs, stubbedCheckpoint });

        const monitor = diagnostics ? new DiagnosticsMonitor() : null;

        try {
            const variant = nangoProps.syncVariant === BASE_VARIANT ? '' : `variant:"${nangoProps.syncVariant}"`;
            nango.log(`Executing -> integration:"${nangoProps.provider}" script:"${syncName}" ${variant}`);

            const script = getIntegrationFile({
                syncName,
                nangoProps,
                location: loadLocation,
                ...(filePath && { filePath })
            });
            const isAction = nangoProps.scriptType === 'action';

            if (!script) {
                const content = `Unable to find script file for "${syncName}"`;
                return { success: false, error: new Error(content), response: null };
            }

            const filename = `${syncName}-${nangoProps.providerConfigKey}.js`;
            try {
                const wrappedCode = `(function() { var module = { exports: {} }; var exports = module.exports; ${script}
                    return module.exports;
                })();
                `;

                const scriptObj = new vm.Script(wrappedCode, {
                    filename
                });

                // We can't await inside require so we pre-load before, a bit wasteful if we don't use them but good enough
                const preloaded = {
                    soap: await loadDynamicModule('soap'),
                    botbuilder: await loadDynamicModule('botbuilder')
                };

                const sandbox = {
                    console,
                    require: (moduleName: string) => {
                        switch (moduleName) {
                            case 'url':
                            case 'node:url':
                                return url;
                            case 'crypto':
                            case 'node:crypto':
                                return crypto;
                            case 'nango':
                                return nangoScript;
                            case 'zod':
                                return zod;
                            case 'unzipper':
                                return unzipper;
                            case 'soap':
                            case 'botbuilder':
                                if (!preloaded[moduleName]) {
                                    throw new Error(
                                        `Module '${moduleName}' needs to be installed on your side in a package.json. You can also test using the Nango dashboard`
                                    );
                                }
                                return preloaded[moduleName];
                            default:
                                throw new Error(`Module '${moduleName}' is not allowed`);
                        }
                    },
                    Buffer,
                    setTimeout,
                    Error,
                    URL,
                    URLSearchParams
                };
                Object.setPrototypeOf(sandbox, null);

                const context = vm.createContext(sandbox, {
                    codeGeneration: {
                        strings: false,
                        wasm: false
                    }
                });
                const scriptExports: {
                    default?: ((nango: NangoActionCLI | NangoSyncCLI, payload?: object) => Promise<unknown>) | nangoScript.CreateAnyResponse;
                } = scriptObj.runInContext(context);

                if (!scriptExports.default) {
                    const content = `There is no default export that is a function for ${syncName}`;
                    return { success: false, error: new Error(content), response: null };
                }
                if (!('type' in scriptExports.default)) {
                    const content = `Invalid default export for ${syncName}`;
                    return { success: false, error: new Error(content), response: null };
                }

                // Start diagnostics monitoring before script execution
                monitor?.start();

                if (nangoProps.scriptType === 'function') {
                    const payload = scriptExports.default;
                    if (payload.type !== 'function') {
                        throw new Error('Incorrect script loaded for function');
                    }
                    if (nangoProps.syncConfig.input) {
                        const valInput = validateData({
                            version: nangoProps.syncConfig.version || '1',
                            input,
                            modelName: nangoProps.syncConfig.input,
                            jsonSchema: nangoProps.syncConfig.models_json_schema
                        });
                        if (Array.isArray(valInput)) {
                            nango.log('Invalid function input. Use `--validation` option to see the details', { level: 'warn' });
                            if (nangoProps.runnerFlags.validateActionInput) {
                                return {
                                    success: false,
                                    response: null,
                                    error: new InvalidActionInputSDKError({ data: input, validation: valInput, model: nangoProps.syncConfig.input })
                                };
                            }
                        }
                    }
                    const connection =
                        payload.requires?.connection === false
                            ? undefined
                            : { connectionId: nangoProps.connectionId, integrationId: nangoProps.providerConfigKey };
                    let trigger;
                    switch (functionTrigger?.kind) {
                        case 'schedule':
                            trigger = { kind: 'schedule' as const, input: null, ...(connection && { connection }) };
                            break;
                        case 'event': {
                            const requestedEvent = input && typeof input === 'object' && 'event' in input ? input['event'] : undefined;
                            const event =
                                functionTrigger.events.find((candidate) => candidate === requestedEvent) ??
                                (requestedEvent === undefined && functionTrigger.events.length === 1 ? functionTrigger.events[0] : undefined);
                            if (!event) {
                                throw new Error(`Provide --input '{"event":"<event>"}' with one of: ${functionTrigger.events.join(', ')}`);
                            }
                            trigger = { kind: 'event' as const, input: { event }, ...(connection && { connection }) };
                            break;
                        }
                        case 'http':
                            trigger = {
                                kind: 'http' as const,
                                input: functionTrigger.debounce?.take === 'all' && !Array.isArray(input) ? [input] : input,
                                ...(connection && { connection }),
                                ...(httpSubscriptions !== undefined && { subscriptions: httpSubscriptions }),
                                request: httpRequest ?? { method: 'POST' as const, path: '/', headers: {}, query: {}, body: input ?? null }
                            };
                            break;
                        default:
                            trigger = { kind: 'invoke' as const, input, ...(connection && { connection }) };
                    }
                    const functionNango = createFunctionCLI({
                        nango,
                        capabilities: functionCapabilities ?? payload.capabilities,
                        requiresConnection: payload.requires?.connection !== false,
                        stubbedMetadata
                    });
                    const output = await payload.exec(functionNango as any, trigger as any);
                    if (functionOutputSchemaRef) {
                        const modelNameOutput = functionOutputSchemaRef.replace('#/definitions/', '');
                        const valOutput = validateData({
                            version: nangoProps.syncConfig.version || '1',
                            input: output,
                            modelName: modelNameOutput,
                            jsonSchema: nangoProps.syncConfig.models_json_schema
                        });
                        if (Array.isArray(valOutput)) {
                            nango.log('Invalid function output. Use `--validation` option to see the details', { level: 'warn' });
                            if (nangoProps.runnerFlags.validateActionOutput) {
                                return {
                                    success: false,
                                    response: null,
                                    error: new InvalidActionOutputSDKError({ data: output, validation: valOutput, model: modelNameOutput })
                                };
                            }
                        }
                    }
                    return { success: true, error: null, response: { output, nango, trigger } };
                }

                if (isAction) {
                    // Validate action input against json schema
                    const valInput = validateData({
                        version: nangoProps.syncConfig.version || '1',
                        input: input,
                        modelName: nangoProps.syncConfig.input,
                        jsonSchema: nangoProps.syncConfig.models_json_schema
                    });
                    if (Array.isArray(valInput)) {
                        nango.log('Invalid action input. Use `--validation` option to see the details', { level: 'warn' });
                        if (nangoProps.runnerFlags.validateActionInput) {
                            return {
                                success: false,
                                response: null,
                                error: new InvalidActionInputSDKError({ data: input, validation: valInput, model: nangoProps.syncConfig.input })
                            };
                        }
                    }

                    const payload = scriptExports.default;
                    if (payload.type !== 'action') {
                        throw new Error('Incorrect script loaded for action');
                    }
                    const output = await payload.exec(nango, input);

                    // Validate action output against json schema
                    const modelNameOutput =
                        nangoProps.syncConfig.models && nangoProps.syncConfig.models.length > 0 ? nangoProps.syncConfig.models[0] : undefined;
                    const valOutput = validateData({
                        version: nangoProps.syncConfig.version || '1',
                        input: output,
                        modelName: modelNameOutput,
                        jsonSchema: nangoProps.syncConfig.models_json_schema
                    });
                    if (Array.isArray(valOutput)) {
                        nango.log('Invalid action output. Use `--validation` option to see the details', { level: 'warn' });
                        if (nangoProps.runnerFlags.validateActionOutput) {
                            return {
                                success: false,
                                response: null,
                                error: new InvalidActionOutputSDKError({ data: output, validation: valOutput, model: modelNameOutput })
                            };
                        }
                    }

                    return { success: true, error: null, response: { output, nango } };
                }

                // Sync
                const syncPayload = scriptExports.default as unknown as nangoScript.CreateSyncResponse<any, any>;
                if (syncPayload.type !== 'sync') {
                    throw new Error('Incorrect script loaded for sync');
                }

                await syncPayload.exec(nango as any);
                return { success: true, response: { output: undefined, nango }, error: null };
            } catch (err) {
                if (err instanceof ActionError) {
                    return {
                        success: false,
                        error: {
                            type: err.type,
                            payload: err.payload || {},
                            status: 500
                        },
                        response: null
                    };
                } else if (err instanceof SDKError) {
                    return {
                        success: false,
                        error: {
                            type: err.code,
                            payload: err.payload,
                            status: 500
                        },
                        response: null
                    };
                } else if (err instanceof AxiosError) {
                    if (err.response?.data) {
                        const errorResponse = err.response.data.payload || err.response.data;
                        return {
                            success: false,
                            error: {
                                type: 'script_http_error',
                                payload: typeof errorResponse === 'string' ? { message: errorResponse } : errorResponse,
                                status: err.response.status
                            },
                            response: null
                        };
                    } else {
                        const tmp = serializeError(err);
                        return {
                            success: false,
                            error: {
                                type: 'script_http_error',
                                payload: { name: tmp.name || 'Error', code: tmp.code, message: tmp.message },
                                status: 500
                            },
                            response: null
                        };
                    }
                } else {
                    const tmp = serializeError(!err || typeof err !== 'object' ? new Error(JSON.stringify(err)) : err);

                    const stacktrace = tmp.stack
                        ? tmp.stack
                              .split('\n')
                              .filter((s, i) => i === 0 || s.includes(filename))
                              .map((s) => s.trim())
                              .slice(0, 5) // max 5 lines
                        : [];

                    return {
                        success: false,
                        error: {
                            type: 'script_internal_error',
                            payload: { name: tmp.name || 'Error', code: tmp.code, message: tmp.message },
                            ...(stacktrace.length > 0 ? { stacktrace } : {}),
                            status: 500
                        },
                        response: null
                    };
                }
            }
        } catch (err) {
            const errorMessage = JSON.stringify(err, ['message', 'name', 'stack'], 2);
            const content = `The script failed to load for ${syncName} with the following error`;

            return { success: false, error: new Error(content, { cause: errorMessage }), response: null };
        } finally {
            nango.log(`Done`);

            // Stop diagnostics monitoring and display results
            if (monitor) {
                const stats = monitor.stop();
                console.log('');
                console.log(formatDiagnostics(stats));
            }
        }
    }
}

function parseJsonArg(raw: string, argName: string): { ok: true; value: any } | { ok: false; message: string } {
    if (raw.startsWith('@') && raw.endsWith('.json')) {
        const fileContents = readFile(raw);
        if (!fileContents) {
            return { ok: false, message: `The ${argName} file could not be read. Please make sure it exists.` };
        }
        try {
            return { ok: true, value: JSON.parse(fileContents) };
        } catch {
            return { ok: false, message: `There was an issue parsing the ${argName} file. Please make sure it is valid JSON.` };
        }
    }
    try {
        return { ok: true, value: JSON.parse(raw) };
    } catch {
        return { ok: false, message: `Failed to parse --${argName}` };
    }
}

function readFile(rawFilePath: string): string | null {
    try {
        const filePath = rawFilePath.replace('@', '');
        const realPath = fs.realpathSync(filePath);
        const fileContents = fs.readFileSync(realPath, 'utf8');

        return fileContents;
    } catch (err) {
        console.log(err);
        return null;
    }
}

function getIntegrationFile({
    syncName,
    location,
    nangoProps,
    filePath
}: {
    syncName: string;
    nangoProps: NangoProps;
    location: string;
    filePath?: string;
}): string | null {
    try {
        const bundleName = filePath
            ? tsToJsPath(filePath.replace(/\.ts$/, '.js'))
            : `${nangoProps.providerConfigKey}_${nangoProps.scriptType}s_${syncName}.cjs`;
        return fs.readFileSync(path.join(location, 'build', bundleName), 'utf8');
    } catch (err) {
        console.log(err);
        return null;
    }
}
