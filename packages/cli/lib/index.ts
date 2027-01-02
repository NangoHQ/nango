#!/usr/bin/env node

/*
 * Copyright (c) 2025 Nango, all rights reserved.
 */
import fs from 'fs';
import path from 'path';

import chalk from 'chalk';
import { Command, Option } from 'commander';
import * as dotenv from 'dotenv';
import figlet from 'figlet';

import { getVersionOutput } from './cli.js';
import { NangoCliExitCode } from './exit-codes.js';
import { migrateToZeroYaml } from './migrations/toZeroYaml.js';
import { generate as generateDocs } from './services/docs.service.js';
import { DryRunService } from './services/dryrun.service.js';
import { Ensure } from './services/ensure.service.js';
import { create } from './services/function-create.service.js';
import { inferIntegrationsFromConnectionId } from './services/interactive.service.js';
import { pullFromCatalog, pullFunction } from './services/pull.service.js';
import { trackCliCommand } from './services/telemetry.service.js';
import { generateTests } from './services/test.service.js';
import verificationService from './services/verification.service.js';
import { SOURCEMAP_OPTIONS } from './types.js';
import { getNangoRootPath, isCI, printDebug, upgradeAction } from './utils.js';
import { parseCustomHeaders, setCustomHeaders } from './utils/customHeaders.js';
import { MissingArgumentError } from './utils/errors.js';
import { checkAndSyncPackageJson } from './zeroYaml/check.js';
import { compileAllFunctions } from './zeroYaml/compile.js';
import { parseIntegrationDefinitions } from './zeroYaml/definitions.js';
import { deploy, validateDeployArguments } from './zeroYaml/deploy.js';
import { dev } from './zeroYaml/dev.js';
import { initZero } from './zeroYaml/init.js';
import { isPath, resolveEntryPoint } from './zeroYaml/project-path.js';
import { ReadableError } from './zeroYaml/utils.js';

import type { DeployOptions, GlobalOptions } from './types.js';
import type { CliTelemetryCommand, NangoYamlParsed, ScriptTypeLiteral } from '@nangohq/types';

const telemetryCommands = new Set<string>([
    'init',
    'create',
    'compile',
    'dev',
    'dryrun',
    'generate:docs',
    'generate:tests',
    'clone',
    'migrate-to-zero-yaml',
    'deploy',
    'pull'
] satisfies CliTelemetryCommand[]);

function isTelemetryCommand(name: string): name is CliTelemetryCommand {
    return telemetryCommands.has(name);
}

class NangoCommand extends Command {
    override createCommand(name: string) {
        const cmd = new Command(name);
        cmd.option('--auto-confirm', 'Auto confirm yes to all prompts.', false);
        cmd.option('--debug', 'Run cli in debug mode, outputting verbose logs.', false);
        // Defining the option with --no- prefix makes it true by default.
        // The option name in the code will be 'interactive'.
        // Passing --no-interactive will set it to false.
        cmd.option('--no-interactive', 'Disable interactive prompts for missing arguments.');
        cmd.option('--no-dependency-update', 'Skip automatic dependency updates and package installation.');
        cmd.option('--no-telemetry', 'Disable anonymous CLI usage telemetry.');

        cmd.hook('preAction', async function (this: Command, actionCommand: Command) {
            const opts = actionCommand.opts<GlobalOptions>();

            // opts.interactive is true by default (from the option default), or false if --no-interactive is passed.
            // We also disable it and dependency updates if we are in a CI environment.
            if (isCI && opts.interactive) {
                console.warn(
                    chalk.yellow(
                        "CI environment detected. Interactive mode has been automatically disabled to prevent hanging. Pass '--no-interactive' to silence this warning."
                    )
                );
            }
            opts.interactive = opts.interactive && !isCI;

            if (isCI && opts.dependencyUpdate) {
                console.warn(
                    chalk.yellow(
                        "CI environment detected. Dependency updates have been automatically disabled to prevent hanging. Pass '--no-dependency-update' to silence this warning."
                    )
                );
            }
            opts.dependencyUpdate = opts.dependencyUpdate && !isCI;

            printDebug(`Running in ${opts.interactive ? 'interactive' : 'non-interactive'} mode.`, opts.debug);

            if (process.env['NANGO_CLI_DEPENDENCY_UPDATE'] === 'false') {
                opts.dependencyUpdate = false;
            }
            printDebug(`Dependency update: ${opts.dependencyUpdate ? 'enabled' : 'disabled'}`, opts.debug);

            if (opts.telemetry === false) {
                process.env['NANGO_CLI_TELEMETRY'] = 'false';
            }
            if (opts.debug) {
                process.env['NANGO_CLI_DEBUG'] = 'true';
            }

            // --header (only on deploy for now) must be set before the first API call, telemetry included.
            const customHeaders = parseCustomHeaders(actionCommand.opts<{ header?: string[] }>().header);
            if (customHeaders.isErr()) {
                actionCommand.error(chalk.red(customHeaders.error.message), { exitCode: NangoCliExitCode.DeployError });
            }
            setCustomHeaders(customHeaders.unwrap());

            const commandName = actionCommand.name();
            if (isTelemetryCommand(commandName)) {
                trackCliCommand(commandName);
            }

            if (opts.debug && fs.existsSync('.env')) {
                printDebug('.env file detected and loaded', opts.debug);
            }

            if (!isCI) {
                await upgradeAction(opts.debug);
            }
        });

        return cmd;
    }
}

const program = new NangoCommand();

dotenv.config();

program
    .name('nango')
    .description(
        `The CLI requires that you set the NANGO_SECRET_KEY_DEV and NANGO_SECRET_KEY_PROD env variables.

In addition for self-Hosting: set the NANGO_HOSTPORT env variable.

Global flag: --auto-confirm - automatically confirm yes to all prompts.

Available environment variables:

# Recommendation: in a ".env" file in ./nango-integrations.

# Authenticates the CLI (get the keys in the dashboard's Environment Settings).
NANGO_SECRET_KEY_DEV=xxxx-xxx-xxxx
NANGO_SECRET_KEY_PROD=xxxx-xxx-xxxx

# Nango's instance URL (OSS: change to http://localhost:3003 or your instance URL).
NANGO_HOSTPORT=https://api.nango.dev # Default value

# Client certificate for a self-hosted API behind mTLS.
# A single PEM that contains both the certificate and private key is enough.
# NANGO_CLI_TLS_CERT=/path/to/client.pem
# NANGO_CLI_TLS_KEY=/path/to/client.key
# NANGO_CLI_TLS_CA=/path/to/ca.pem
# NANGO_CLI_TLS_KEY_PASSPHRASE=

# How to handle CLI upgrades ("prompt", "auto" or "ignore").
NANGO_CLI_UPGRADE_MODE=prompt # Default value

# Whether to prompt before deployments.
NANGO_DEPLOY_AUTO_CONFIRM=false # Default value

# Skip automatic dependency updates and package installation (useful for CI/monorepos).
NANGO_CLI_DEPENDENCY_UPDATE=true # Default value
`
    )
    .version(getVersionOutput(), '-v, --version', 'Print the version of the Nango CLI and Nango Server.');

// don't allow global options to leak into sub commands
program.enablePositionalOptions(true);

program.addHelpText('before', chalk.green(figlet.textSync('Nango CLI')));

program
    .command('version')
    .description('Print the version of the Nango CLI and Nango Server.')
    .action(function (this: Command) {
        const versionOutput = getVersionOutput();
        console.log(versionOutput);
    });

program
    .command('init')
    .argument('[path]', 'Optional: The path to initialize the Nango project in. Defaults to the current directory.')
    .description('Initialize a new Nango project')
    .option('--copy', 'Optional: Only copy files, will not npm install or pre-compile', false)
    .action(async function (this: Command) {
        const { debug, copy, interactive, dependencyUpdate } = this.opts<GlobalOptions & { copy: boolean }>();
        let [projectPath] = this.args;
        const currentPath = process.cwd();

        try {
            const ensure = new Ensure(interactive);
            projectPath = await ensure.projectPath(projectPath);
        } catch (err: any) {
            console.error(chalk.red(err.message));
            process.exit(1);
        }

        const absolutePath = path.resolve(currentPath, projectPath);

        const check = await verificationService.preCheck({ fullPath: absolutePath, debug });
        if (check.isZeroYaml) {
            console.log(chalk.red(`The path provided is already a Nango integrations folder.`));
            return;
        }

        const res = await initZero({ absolutePath, debug, onlyCopy: copy, dependencyUpdate });
        if (!res) {
            process.exitCode = 1;
            return;
        }

        console.log(chalk.green(`Nango integrations initialized in ${absolutePath}`));
        return;
    });

program
    .command('create')
    .description('Create a new Nango function scaffold')
    .option('--sync', 'Create a new sync scaffold')
    .option('--action', 'Create a new action scaffold')
    .option('--on-event', 'Create a new on event scaffold')
    .argument('[integration]', 'Integration name, e.g. "google-calendar"')
    .argument('[name]', 'Name of the sync/action, e.g. "calendar-events"')
    .action(async function (this: Command) {
        const { debug, sync, action, onEvent, interactive } = this.opts();
        let [integration, name] = this.args;
        const absolutePath = process.cwd();

        const precheck = await verificationService.ensureZeroYaml({ fullPath: absolutePath, debug });
        if (!precheck) return;

        try {
            const ensure = new Ensure(interactive);
            const functionType = await ensure.functionType({ sync, action, onEvent });

            let integrations: string[] = [];

            const definitions = await parseIntegrationDefinitions({ fullPath: absolutePath, debug: debug });
            if (definitions.isOk()) {
                integrations = definitions.value.integrations.flatMap((i) => i.providerConfigKey);
            } else {
                console.error(chalk.red(definitions.error));
            }

            integration = await ensure.integration(integration, { integrations });
            name = await ensure.functionName(name, functionType);

            await create({ absolutePath, functionType, integration, name });
        } catch (err: any) {
            console.error(chalk.red(err.message));
            if (err instanceof MissingArgumentError) {
                this.help();
            }
            process.exit(1);
        }
    });

program
    .command('compile')
    .description(
        'Compile the integration files to JavaScript and update the .nango directory. This is useful for one off changes instead of watching for changes continuously.'
    )
    .addOption(new Option('--sourcemap <mode>', 'Source map mode for compiled function bundles.').choices(SOURCEMAP_OPTIONS).default('inline'))
    .action(async function (this: Command) {
        const { debug, interactive, dependencyUpdate, sourcemap } = this.opts<GlobalOptions>();
        const fullPath = process.cwd();

        const precheck = await verificationService.ensureZeroYaml({ fullPath, debug });
        if (!precheck) return;

        const resCheck = await checkAndSyncPackageJson({ fullPath, debug, dependencyUpdate });
        if (resCheck.isErr()) {
            console.log(chalk.red('Failed to check and sync package.json. Exiting'));
            process.exitCode = NangoCliExitCode.CompileError;
            return;
        }

        const res = await compileAllFunctions({ fullPath, debug, interactive, sourcemap });
        if (res.isErr()) {
            process.exitCode = NangoCliExitCode.CompileError;
        }
    });

program
    .command('dryrun')
    .description('Dry run a sync, action, or function against an existing connection in cloud.')
    .argument('[file]', 'The path of the sync, action, or function to run. Passing its name instead is deprecated.')
    .argument('[connection_id]', 'The ID of the connection to use.')
    .option('-e, --environment [environment]', 'The Nango environment. If not provided, you will be prompted to select one.')
    .option(
        '-l, --lastSyncDate [lastSyncDate]',
        'Optional (for syncs only): last sync date to retrieve records greater than this date. The format is any string that can be successfully parsed by `new Date()` in JavaScript'
    )
    .option('--variant [variant]', 'Optional: The variant of the sync to run for the dryrun. If not provided, the base variant will be used.')
    .option(
        '-i, --input [input]',
        'Optional: input to pass to the function. The `input` can be supplied in either JSON format or as a plain string. For example --input \'{"foo": "bar"}\'  --input \'foobar\'. ' +
            'For event functions, pass --input \'{"event":"pre-connection-deletion"}\'. ' +
            'You can also pass a file path prefixed with `@` to the input and appended by `json`, for example @fixtures/data.json. Note that only json files can be passed.'
    )
    .option(
        '-m, --metadata [metadata]',
        'Optional (for syncs only): metadata to stub for the sync script supplied in JSON format, for example --metadata \'{"foo": "bar"}\'. ' +
            'You can also pass a file path prefixed with `@` to the metadata and appended by `json`, for example @fixtures/metadata.json. Note that only json files can be passed.'
    )
    .option(
        '-c, --checkpoint [checkpoint]',
        'Optional (for syncs only): checkpoint to stub for the sync script supplied in JSON format, for example --checkpoint \'{"lastPage": "3"}\'. ' +
            'You can also pass a file path prefixed with `@` to the checkpoint and appended by `json`, for example @fixtures/checkpoint.json. Note that only json files can be passed.'
    )
    .option(
        '--integration-id [integrationId]',
        'Optional: The integration id to use for the dryrun. If not provided, the integration id will be inferred from the connection id.'
    )
    .option('--trigger-http <request>', 'Optional: Simulated incoming HTTP request as JSON or @file.json. Cannot be combined with --input.')
    .option('--validate, --validation', 'Optional: Enforce input, output and records validation', false)
    .option('--save, --save-responses', 'Optional: Save all dry run responses to <integration>/tests/<name>.test.json for unit tests', false)
    .option('--diagnostics', 'Optional: Display performance diagnostics including memory usage and CPU metrics', false)
    .addOption(new Option('--sourcemap <mode>', 'Source map mode for compiled function bundles.').choices(SOURCEMAP_OPTIONS).default('inline'))
    .action(async function (this: Command) {
        const {
            autoConfirm,
            debug,
            interactive,
            dependencyUpdate,
            integrationId,
            validation,
            saveResponses,
            input,
            triggerHttp,
            lastSyncDate,
            variant,
            metadata,
            checkpoint,
            diagnostics,
            sourcemap
        } = this.opts();
        const shouldValidate = validation || saveResponses;
        const fullPath = process.cwd();
        let [name, connectionId] = this.args;
        let { environment } = this.opts();
        let resolvedIntegrationId: string | undefined = integrationId;

        const precheck = await verificationService.ensureZeroYaml({ fullPath, debug });
        if (!precheck) return;

        try {
            const ensure = new Ensure(interactive);
            environment = await ensure.environment(environment, debug);

            const definitions = await parseIntegrationDefinitions({ fullPath, debug });
            if (definitions.isErr()) {
                console.error(chalk.red('Could not build function definitions to select from.'));
                process.exitCode = NangoCliExitCode.DryrunError;
                return;
            }

            let integrationFilter: string[] | undefined = integrationId ? [integrationId] : undefined;
            if (name && isPath(name)) {
                const entryPoint = resolveEntryPoint({ fullPath, file: name, entryPoints: definitions.value.entryPoints });
                if (entryPoint.isErr()) {
                    throw entryPoint.error;
                }
                if (integrationId) {
                    throw new Error('--integration-id cannot be used with a file.');
                }
                name = entryPoint.value.name;
                integrationFilter = [entryPoint.value.integrationId];
            } else if (name) {
                console.warn(chalk.yellow('Passing a name is deprecated. Use `nango dryrun <file> <connection_id>` instead.'));
            }
            if (connectionId && !integrationFilter) {
                // integration id not provided, try to infer it from the connection id
                const inferred = await inferIntegrationsFromConnectionId(connectionId, environment);
                if (inferred.length > 0) {
                    integrationFilter = inferred;
                } else {
                    printDebug(`Warning: No integrations inferred from connection "${connectionId}" in environment "${environment}".`, debug);
                }
            }

            const filteredIntegrations = definitions.value.integrations.filter((i) => !integrationFilter || integrationFilter.includes(i.providerConfigKey));
            if (integrationFilter && filteredIntegrations.length === 0) {
                throw new Error(`Integration "${integrationFilter.join(', ')}" not found in this project.`);
            }

            const functions = filteredIntegrations.flatMap(({ syncs, actions, providerConfigKey }) => [
                ...[...syncs, ...actions].map(({ name, type }) => ({ name, type: type as string, integration: providerConfigKey })),
                ...definitions.value.functions
                    .filter((fn) => fn.integrationId === providerConfigKey)
                    .map(({ name }) => ({ name, type: 'function', integration: providerConfigKey }))
            ]);

            // Fail early if the provided name doesn't exist in the selected integrations.
            if (name) {
                const allScriptNames = new Set([
                    ...functions.map((fn) => fn.name),
                    ...filteredIntegrations.flatMap((i) => Object.values(i.onEventScripts).flat())
                ]);
                if (!allScriptNames.has(name)) {
                    const hint = integrationFilter ? ` in integration "${integrationFilter.join(', ')}"` : '';
                    throw new Error(`No script named "${name}" found${hint}`);
                }
            }

            // When the name is already provided as an arg, derive the integration from definitions.
            // When interactive, the picker returns both name + integration so same-named functions across different integrations are never ambiguous.
            if (name) {
                const matches = filteredIntegrations.filter(
                    (i) =>
                        functions.some((fn) => fn.integration === i.providerConfigKey && fn.name === name) ||
                        Object.values(i.onEventScripts).flat().includes(name!)
                );
                if (matches.length === 1) {
                    resolvedIntegrationId = matches[0]!.providerConfigKey;
                } else if (matches.length > 1) {
                    // Ambiguous: same script name exists in multiple integrations
                    resolvedIntegrationId = await ensure.integrationForScript(
                        name,
                        matches.map((i) => i.providerConfigKey)
                    );
                }
            } else {
                const selected = await ensure.functionWithIntegration(functions);
                name = selected.name;
                resolvedIntegrationId = selected.integration;
            }

            const selectedFunction = definitions.value.functions.find((fn) => fn.name === name && fn.integrationId === resolvedIntegrationId);
            connectionId =
                selectedFunction?.requires.connection === false
                    ? (connectionId ?? '')
                    : await ensure.connection(connectionId, environment, resolvedIntegrationId);
        } catch (err: any) {
            console.error(chalk.red(err.message));
            if (err instanceof MissingArgumentError) {
                this.help();
            }
            process.exitCode = NangoCliExitCode.DryrunError;
            return;
        }

        const resCheck = await checkAndSyncPackageJson({ fullPath, debug, dependencyUpdate });
        if (resCheck.isErr()) {
            console.log(chalk.red('Failed to check and sync package.json. Exiting'));
            process.exitCode = NangoCliExitCode.CompileError;
            return;
        }

        const res = await compileAllFunctions({ fullPath, debug, interactive, sourcemap });
        if (res.isErr()) {
            process.exitCode = NangoCliExitCode.CompileError;
            return;
        }

        const dryRun = new DryRunService({ fullPath, validation: shouldValidate });
        const resDryRun = await dryRun.run({
            autoConfirm,
            debug,
            interactive,
            dependencyUpdate,
            sync: name,
            connectionId,
            optionalEnvironment: environment,
            ...(resolvedIntegrationId && { optionalProviderConfigKey: resolvedIntegrationId }),
            saveResponses,
            input,
            triggerHttp,
            lastSyncDate,
            variant,
            metadata,
            checkpoint,
            diagnostics
        });
        if (resDryRun.isErr()) {
            process.exitCode = NangoCliExitCode.DryrunError;
            return;
        }
    });

program
    .command('dev')
    .description('Watch tsc files while developing.')
    .action(async function (this: Command) {
        const { debug, dependencyUpdate, interactive } = this.opts<GlobalOptions>();
        const fullPath = process.cwd();

        const precheck = await verificationService.ensureZeroYaml({ fullPath, debug });
        if (!precheck) return;

        const resCheck = await checkAndSyncPackageJson({ fullPath, debug, dependencyUpdate });
        if (resCheck.isErr()) {
            console.log(chalk.red('Failed to check and sync package.json. Exiting'));
            process.exitCode = 1;
            return;
        }

        await dev({ fullPath, debug, interactive });
    });

program
    .command('deploy')
    .description('Deploy a Nango integration')
    .argument('[environment]', 'The target environment (e.g., "dev" or "prod")')
    .argument('[file]', 'Optional: Deploy only this script file (e.g., "github/tools/getIssue.ts").')
    .option('-v, --version [version]', 'Optional: Set the deployment version for syncs/actions. Has no effect on functions.')
    .option('-s, --sync [syncName]', 'Deprecated, pass the script file instead. Optional deploy only this sync name.')
    .option('-a, --action [actionName]', 'Deprecated, pass the script file instead. Optional deploy only this action name.')
    .option('-i, --integration [integrationId]', 'Optional: Deploy all scripts related to a specific integration.')
    .option('--allow-destructive', 'Allow destructive changes to be deployed without confirmation. Requires --auto-confirm.', false)
    .option(
        '-H, --header <header>',
        'Optional: Extra header sent with every request to the Nango API, as "Name: value". Repeatable. Use it to pass a proxy in front of a self-hosted instance, like Cloudflare Access.',
        (value: string, previous: string[] = []) => [...previous, value]
    )
    .addOption(new Option('--sourcemap <mode>', 'Source map mode for compiled function bundles.').choices(SOURCEMAP_OPTIONS).default('inline'))
    .action(async function (this: Command, environment?: string, file?: string) {
        const options = this.opts<DeployOptions>();
        const { debug, interactive, dependencyUpdate, sourcemap } = options;
        const fullPath = process.cwd();

        try {
            const ensure = new Ensure(interactive);
            environment = await ensure.environment(environment, debug);
        } catch (err: any) {
            console.error(chalk.red(err.message));
            if (err instanceof MissingArgumentError) {
                this.help();
            }
            process.exitCode = NangoCliExitCode.DeployError;
            return;
        }

        const validArguments = validateDeployArguments({ environment, file, options });
        if (validArguments.isErr()) {
            console.error(chalk.red(validArguments.error.message));
            process.exitCode = NangoCliExitCode.DeployError;
            return;
        }

        const precheck = await verificationService.ensureZeroYaml({ fullPath, debug });
        if (!precheck) return;

        const resCheck = await checkAndSyncPackageJson({ fullPath, debug, dependencyUpdate });
        if (resCheck.isErr()) {
            console.log(chalk.red('Failed to check and sync package.json. Exiting'));
            process.exitCode = NangoCliExitCode.CompileError;
            return;
        }

        const resCompile = await compileAllFunctions({ fullPath, debug, interactive, sourcemap });
        if (resCompile.isErr()) {
            process.exitCode = NangoCliExitCode.CompileError;
            return;
        }

        const res = await deploy({ fullPath, options, environmentName: environment, file, interactive });
        if (res.isErr()) {
            process.exitCode = NangoCliExitCode.DeployError;
            return;
        }
    });

program
    .command('migrate-to-zero-yaml')
    .description('Migrate from nango.yaml to pure typescript')
    .action(async function (this: Command) {
        const { debug, dependencyUpdate } = this.opts<DeployOptions>();
        const fullPath = process.cwd();
        const precheck = await verificationService.ensureNangoYaml({ fullPath, debug });
        if (!precheck) {
            return;
        }

        await migrateToZeroYaml({ fullPath, debug, dependencyUpdate });
    });

program
    .command('generate:docs')
    .option('-p, --path [path]', 'Optional: The relative path to generate the docs for. Defaults to the same directory as the script.')
    .option('--integration-templates', 'Optional: for the nango integration templates repo', false)
    .description('Generate documentation for the integration functions')
    .action(async function (this: Command) {
        const { debug, dependencyUpdate, path: optionalPath, integrationTemplates } = this.opts();
        const fullPath = path.resolve(process.cwd(), this.args[0] || '');

        const precheck = await verificationService.ensureZeroYaml({ fullPath, debug });
        if (!precheck) return;

        const resCheck = await checkAndSyncPackageJson({ fullPath, debug, dependencyUpdate });
        if (resCheck.isErr()) {
            console.log(chalk.red('Failed to check and sync package.json. Exiting'));
            process.exitCode = 1;
            return;
        }

        const def = await parseIntegrationDefinitions({ fullPath, debug });
        if (def.isErr()) {
            console.log('');
            console.log(def.error instanceof ReadableError ? def.error.toText() : chalk.red(def.error.message));
            process.exitCode = 1;
            return;
        }

        const parsed: NangoYamlParsed = def.value;

        const ok = await generateDocs({ absolutePath: fullPath, path: optionalPath, debug, isForIntegrationTemplates: integrationTemplates, parsed });

        if (ok) {
            console.log(chalk.green(`Docs have been generated`));
        }
    });

program
    .command('generate:tests')
    .option('-i, --integration <integrationId>', 'Generate tests only for a specific integration')
    .option('-s, --sync <syncName>', 'Generate tests only for a specific sync')
    .option('-a, --action <actionName>', 'Generate tests only for a specific action')
    .description('Generate tests for integration scripts and config files')
    .action(async function (this: Command) {
        const { debug, dependencyUpdate, integration: integrationId, sync: syncName, action: actionName, autoConfirm } = this.opts();
        const absolutePath = path.resolve(process.cwd(), this.args[0] || '');

        const precheck = await verificationService.ensureZeroYaml({ fullPath: absolutePath, debug });
        if (!precheck) return;

        const { success, generatedFiles } = await generateTests({
            absolutePath,
            integrationId,
            syncName,
            actionName,
            debug: Boolean(debug),
            autoConfirm: Boolean(autoConfirm),
            dependencyUpdate
        });

        if (success) {
            if (generatedFiles.length > 0) {
                console.log(chalk.green(`Generated ${generatedFiles.length} test file(s):`));
                for (const file of generatedFiles) {
                    console.log(chalk.cyan(`  ${path.relative(process.cwd(), file)}`));
                }
            } else {
                console.log(chalk.yellow(`No test files were generated. Make sure you have mocks in place.`));
            }
        } else {
            console.log(chalk.red(`Failed to generate tests`));
        }
    });

program
    .command('clone', { hidden: true })
    .argument('[template]')
    .allowUnknownOption()
    .action(() => {
        console.error(chalk.red('`nango clone` has been removed.'));
        console.error(chalk.gray('Pull a catalog function with: nango pull <integration> <function> --catalog'));
        process.exitCode = 1;
    });
program
    .command('pull')
    .description("Pull a function's TypeScript source from your environment or from the public catalog")
    .argument('<integration>', 'Integration name')
    .argument('<name>', 'Function name')
    .option('-c, --catalog', 'Pull from the public catalog')
    .option('-e, --env <environment>', 'Pull from a deployed function in this environment')
    .option('-t, --target <integration>', 'With --catalog, the integration to write the function for, when its name differs from the provider')
    .option('-s, --sync', 'Disambiguate to a sync when multiple functions share the name')
    .option('-a, --action', 'Disambiguate to an action when multiple functions share the name')
    .option('--on-event', 'Disambiguate to an on-event script when multiple functions share the name')
    .option('-f, --force', 'Overwrite existing files without prompting', false)
    .action(async function (this: Command, integration: string, name: string) {
        const { debug, autoConfirm, force, interactive } = this.opts<GlobalOptions & { force: boolean }>();
        const opts = this.opts<{
            catalog?: boolean;
            env?: string;
            target?: string;
            sync?: boolean;
            action?: boolean;
            onEvent?: boolean;
        }>();
        const fullPath = process.cwd();

        const precheck = await verificationService.ensureZeroYaml({ fullPath, debug });
        if (!precheck) return;

        if (opts.catalog && opts.env) {
            console.error(chalk.red('Specify only one of --catalog or --env <environment>.'));
            console.error(chalk.gray('Examples:'));
            console.error(chalk.gray('  nango pull github list-repos --catalog'));
            console.error(chalk.gray('  nango pull github list-repos --env dev'));
            process.exitCode = 1;
            return;
        }

        if (opts.target && !opts.catalog) {
            console.error(chalk.red('--target can only be used with --catalog.'));
            console.error(chalk.gray('Example:'));
            console.error(chalk.gray('  nango pull github list-repos --catalog --target my-github'));
            process.exitCode = 1;
            return;
        }

        const typeFlags = [opts.sync && 'sync', opts.action && 'action', opts.onEvent && 'on-event'].filter(Boolean) as ScriptTypeLiteral[];
        if (typeFlags.length > 1) {
            console.error(chalk.red('Specify at most one of --sync, --action, --on-event.'));
            process.exitCode = 1;
            return;
        }
        const type = typeFlags[0];

        const baseOptions = {
            fullPath,
            integrationId: integration,
            name,
            type,
            debug,
            force,
            autoConfirm,
            interactive
        };

        let success: boolean;
        if (opts.catalog) {
            success = await pullFromCatalog({ ...baseOptions, target: opts.target });
        } else {
            let environmentName: string;
            try {
                environmentName = await new Ensure(interactive).environment(opts.env, debug);
            } catch (err: any) {
                console.error(chalk.red(err.message));
                if (err instanceof MissingArgumentError) {
                    this.outputHelp();
                }
                process.exitCode = 1;
                return;
            }
            success = await pullFunction({ ...baseOptions, environmentName });
        }

        if (!success) {
            process.exitCode = 1;
        }
    });

program
    .command('cli-location', { hidden: true })
    .alias('cli')
    .action(() => {
        getNangoRootPath(true);
    });

program.parse();
