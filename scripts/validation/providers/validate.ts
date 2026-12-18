import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import Ajv from 'ajv';
import chalk from 'chalk';
import { dump, load } from 'js-yaml';

import type { Provider, ProviderAlias } from '@nangohq/types';

type ExtendedProvider = Provider & ProviderAlias;

// Function to recursively search for connectionConfig in the provider value
interface Ref {
    path: string[];
    key: string;
}

console.log('🕵️‍♂️ Validate providers.yaml');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pathSchema = path.join(__dirname, 'schema.json');
const pathProviders = path.join(__dirname, '../../../packages/providers/providers.yaml');
const pathConnectionScripts = path.join(__dirname, '../../../packages/server/lib/hooks/connection/index.ts');
const pathWebhooks = path.join(__dirname, '../../../packages/server/lib/webhook/index.ts');

// Schema
const ajv = new Ajv({ allErrors: true, discriminator: true });
const schemaJson = fs.readFileSync(pathSchema);
const validator = ajv.compile(JSON.parse(schemaJson.toString()));
console.log('loaded schema.json', pathSchema);

// Providers
const providersYaml = fs.readFileSync(pathProviders);
console.log('loaded providers.yaml', pathProviders, providersYaml.toString().length);
const providersJson = load(providersYaml.toString()) as Record<string, Provider>;
console.log('parsed providers', Object.keys(providersJson));
const webhookContent = fs.readFileSync(pathWebhooks, 'utf-8');
const scriptsContent = fs.readFileSync(pathConnectionScripts, 'utf-8');

// Validation
console.log('validating...');
validator(providersJson);
if (validator.errors) {
    console.error(chalk.red('error'), validator.errors);
    process.exit(1);
}

// Allow `{}` (empty-object YAML syntax) but flag any other `{` not preceded by `$` or `]`
const invalidInterpolation = /(?<!(\$|]))\{(?!\s*})/g;
for (const [providerKey, provider] of Object.entries(providersJson)) {
    // Skip validation for 'sage-intacct' provider, we need this so that we can specify the element attribute
    // Skip validation for 'semble', 'monday-api-key', 'laylo' and 'enigma', their query/data fields are literal GraphQL bodies
    if (
        providerKey === 'sage-intacct' ||
        providerKey === 'supabase-mcp' ||
        providerKey === 'semble' ||
        providerKey === 'monday-api-key' ||
        providerKey === 'laylo' ||
        providerKey === 'enigma'
    ) {
        continue;
    }

    const { credentials, connection_config, integration_config, ...providerWithoutSensitive } = provider;
    const strippedProviderYaml = dump({ [providerKey]: providerWithoutSensitive });
    const match = [...strippedProviderYaml.matchAll(invalidInterpolation)];
    if (match.length > 0) {
        console.error(chalk.red('error'), 'Provider', chalk.blue(providerKey), `contains interpolation errors. A \`{\` does not have a \`$\` in front of it.`);
        process.exit(1);
    }
}

console.log('✅ JSON schema valid');

// Check if files exist
console.log('Checking values...');
const docsPath = path.join(__dirname, '../../../docs/api-integrations');
const svgPath = path.join(__dirname, '../../../packages/webapp/public/images/template-logos');

// store a global flag so we don't stop at first error
let error = false;
for (const [providerKey, provider] of Object.entries(providersJson)) {
    validateProvider(providerKey, provider);
}

if (error) {
    console.error('❌ providers.yaml contains some errors');
    process.exit(1);
}

console.log('✅ All providers are valid');

// ---------------------- Helpers

/**
 * Validate one provider
 */
function validateProvider(providerKey: string, provider: ExtendedProvider) {
    const filename = provider.docs?.split('/').slice(-1)[0]; // filename could be different from providerConfigKey
    const mdx = path.join(docsPath, `${filename}.mdx`);
    const svg = path.join(svgPath, `${providerKey}.svg`);
    const connectMdx = path.join(docsPath, `${providerKey}/connect.mdx`);
    const filenameConnectMdx = path.join(docsPath, `${filename}/connect.mdx`);
    let hasValidConnect = false;
    const headers = new Set<string>();

    const providerExistsInDocs = fs.existsSync(path.join(docsPath, providerKey, 'connect.mdx'));

    const aliasTarget = provider.alias ? (providersJson[provider.alias] as { nango_managed_app?: boolean } | undefined) : undefined;
    if (aliasTarget?.nango_managed_app && !('nango_managed_app' in provider)) {
        console.error(
            chalk.red('error'),
            chalk.blue(providerKey),
            `is an alias of "${provider.alias}", which has "nango_managed_app: true". Set "nango_managed_app" explicitly: an alias needs its own Nango-managed app`
        );
        error = true;
    }

    if (providerExistsInDocs && !['OAUTH1', 'OAUTH2', 'OAUTH2CC'].includes(provider.auth_mode)) {
        if (!provider.docs_connect) {
            console.error(chalk.red('error'), chalk.blue(providerKey), `does not have a "docs_connect" property defined`);
            error = true;
        }
        if (!provider.docs) {
            console.error(chalk.red('error'), chalk.blue(providerKey), `does not have a "docs" property defined`);
            error = true;
        }
    }

    if (!fs.existsSync(mdx)) {
        console.error(chalk.red('error'), chalk.blue(providerKey), `Documentation file not found`);
        console.error(`Expected file: ${mdx}`);
        error = true;
    }
    if (!fs.existsSync(svg)) {
        console.error(chalk.red('error'), chalk.blue(providerKey), `SVG file not found`);
        console.error(`Expected file: ${svg}`);
        error = true;
    }
    let connectMdxPath: string | null = null;
    if (provider.docs_connect) {
        const connectMdxExists = fs.existsSync(connectMdx);
        const filenameConnectMdxExists = fs.existsSync(filenameConnectMdx);
        if (!connectMdxExists && !filenameConnectMdxExists) {
            console.error(chalk.red('error'), chalk.blue(providerKey), `Connect.mdx file not found`);
            console.error(`Expected file: ${connectMdx} or ${filenameConnectMdx}`);
            error = true;
        } else {
            hasValidConnect = true;
            connectMdxPath = connectMdxExists ? connectMdx : filenameConnectMdx;
            const content = fs.readFileSync(connectMdxPath).toString();
            const matched = content.matchAll(/^[#]+\sStep[a-zA-Z0-9:()._ -]+$/gim);
            for (const match of matched) {
                headers.add(
                    match[0]
                        .toLocaleLowerCase()
                        .replace(/^[#]+ /, '#')
                        .replaceAll(/\s/g, '-')
                        .replaceAll(/[:()._]/g, '')
                );
            }
        }
    }

    // Find all connectionConfig references
    const connectionConfigReferences = findConnectionConfigReferences(provider);

    // Check if referenced connectionConfig keys exist in the connection_config property
    if (connectionConfigReferences.length > 0) {
        for (const reference of connectionConfigReferences) {
            const defined =
                (provider.connection_config && reference.key in provider.connection_config) ||
                (provider.integration_config && reference.key in provider.integration_config);
            const inTokenResponseMetadata = provider.token_response_metadata?.includes(reference.key);

            if (!defined && !inTokenResponseMetadata) {
                console.error(
                    chalk.red('error'),
                    chalk.blue(providerKey),
                    `"${reference.path.join('" > "')}" use "connectionConfig.${reference.key}", but it's not defined in "connection_config" or "integration_config"`
                );
                error = true;
                continue;
            }
        }

        // Check connection config validity
        for (const [key, schema] of Object.entries(provider.connection_config || [])) {
            if (schema.doc_section) {
                if (!provider.docs_connect) {
                    console.error(
                        chalk.red('error'),
                        chalk.blue(providerKey),
                        `"connection_config > ${key}" defines a "doc_section" but has no "docs_connect" property`
                    );
                    error = true;
                } else if (hasValidConnect) {
                    if (!headers.has(schema.doc_section)) {
                        console.error(
                            chalk.red('error'),
                            chalk.blue(providerKey),
                            `"connection_config > ${key} > doc_section" does not exist in ${providerKey}/connect.mdx`
                        );
                        error = true;
                    }
                }
            }
        }

        // Check credentials validity
        for (const [key, schema] of Object.entries(provider.credentials || [])) {
            if (schema.doc_section) {
                if (!provider.docs_connect) {
                    console.error(
                        chalk.red('error'),
                        chalk.blue(providerKey),
                        `"credentials > ${key}" defines a "doc_section" but has no "docs_connect" property`
                    );
                    error = true;
                } else if (hasValidConnect) {
                    if (!headers.has(schema.doc_section)) {
                        console.error(
                            chalk.red('error'),
                            chalk.blue(providerKey),
                            `"credentials > ${key} > doc_section" does not exist in ${providerKey}/connect.mdx`
                        );
                        error = true;
                    }
                }
            }
        }
    } else if (provider.connection_config && !provider.alias && provider.auth_mode !== 'MCP_OAUTH2_GENERIC' && provider.auth_mode !== 'AWS_SIGV4') {
        // MCP_OAUTH2_GENERIC uses connection_config programmatically for dynamic discovery, not via YAML interpolation
        console.error(chalk.red('error'), chalk.blue(providerKey), `"connection_config" is defined but not required`);
        error = true;
    }

    if (provider.auth_mode === 'API_KEY') {
        if (!provider.credentials?.['apiKey']) {
            console.error(chalk.red('error'), chalk.blue(providerKey), `"credentials" > "apiKey" is not defined`);
            error = true;
        }
        if (!provider.proxy?.verification) {
            console.warn(chalk.yellow('warning'), chalk.blue(providerKey), `does not have "proxy" > "verification" set`);
        }
    } else if (provider.auth_mode === 'BASIC' || provider.auth_mode === 'SIGNATURE') {
        if (!provider.credentials?.['username']) {
            console.warn(chalk.yellow('warning'), chalk.blue(providerKey), `"credentials" > "username" is not defined`);
        }
        if (!provider.credentials?.['password']) {
            console.warn(chalk.yellow('warning'), chalk.blue(providerKey), `"credentials" > "password" is not defined`);
        }
        if (!provider.proxy?.verification) {
            console.warn(chalk.yellow('warning'), chalk.blue(providerKey), `does not have "proxy" > "verification" set`);
        }
    } else if (provider.auth_mode === 'TWO_STEP') {
        if (!provider.credentials) {
            console.warn(chalk.yellow('warning'), chalk.blue(providerKey), `"credentials" are not defined for TWO_STEP auth mode`);
        }
    } else if (provider.auth_mode === 'JWT') {
        if (!provider.credentials) {
            console.warn(chalk.yellow('warning'), chalk.blue(providerKey), `"credentials" are not defined for JWT auth mode`);
        }
    } else if (provider.auth_mode === 'OAUTH2_CC') {
        if (!provider.credentials) {
            console.warn(chalk.yellow('warning'), chalk.blue(providerKey), `"credentials" are not defined for OAUTH2_CC auth mode`);
        }
    } else if (provider.auth_mode === 'AWS_SIGV4') {
        if (!provider.credentials) {
            console.error(chalk.red('error'), chalk.blue(providerKey), `"credentials" must be defined for AWS_SIGV4 providers`);
            error = true;
        } else if (!provider.credentials['role_arn']) {
            console.error(chalk.red('error'), chalk.blue(providerKey), `"credentials" > "role_arn" must be defined for AWS_SIGV4 providers`);
            error = true;
        }
    } else if (provider.auth_mode === 'APP_STORE') {
        if (!provider.credentials) {
            console.error(chalk.red('error'), chalk.blue(providerKey), `"credentials" must be defined for APP_STORE providers`);
            error = true;
        } else {
            for (const field of ['issuerId', 'privateKeyId', 'privateKey']) {
                if (!provider.credentials[field]) {
                    console.error(chalk.red('error'), chalk.blue(providerKey), `"credentials" > "${field}" must be defined for APP_STORE providers`);
                    error = true;
                }
            }
        }
    } else {
        if (provider.credentials) {
            console.error(chalk.red('error'), chalk.blue(providerKey), `"credentials" is defined but not required`);
            error = true;
        }
    }
    if (provider.proxy?.verification && provider?.credentials_verification_script) {
        console.error(
            chalk.red('error'),
            chalk.blue(providerKey),
            `"cannot contain both "proxy.verification" and "credentials_verification_script". Only one should be defined.`
        );
        error = true;
    }
    if (provider.token_request_auth_method === 'none' && 'authorization_method' in provider && provider.authorization_method) {
        console.error(
            chalk.red('error'),
            chalk.blue(providerKey),
            `cannot contain both "token_request_auth_method: none" and "authorization_method". A public client sends its client_id in the body.`
        );
        error = true;
    }

    if (provider.webhook_routing_script) {
        if (!webhookContent.includes(provider.webhook_routing_script)) {
            console.error(
                chalk.red('error'),
                chalk.blue(providerKey),
                `webhook_routing_script "${provider.webhook_routing_script}" not found in webhook routing index.ts`
            );
            error = true;
        }
    }

    if (provider.post_connection_script) {
        if (!scriptsContent.includes(provider.post_connection_script)) {
            console.error(
                chalk.red('error'),
                chalk.blue(providerKey),
                `post_connection_script "${provider.post_connection_script}" not found in connection scripts index.ts`
            );
            error = true;
        }
    }

    if (provider.pre_connection_deletion_script) {
        if (!scriptsContent.includes(provider.pre_connection_deletion_script)) {
            console.error(
                chalk.red('error'),
                chalk.blue(providerKey),
                `pre_connection_deletion_script "${provider.pre_connection_deletion_script}" not found in connection scripts index.ts`
            );
            error = true;
        }
    }

    if (provider.credentials_verification_script) {
        if (!scriptsContent.includes(provider.credentials_verification_script)) {
            console.error(
                chalk.red('error'),
                chalk.blue(providerKey),
                `credentials_verification_script "${provider.credentials_verification_script}" not found in connection scripts index.ts`
            );
            error = true;
        }
    }
}

/**
 * Recursively look for connectionConfig and check if they are well defined in connection_config
 */
function findConnectionConfigReferences(obj: Record<string, any>, path: string[] = []): Ref[] {
    const references: Ref[] = [];
    if (!(typeof obj === 'object') || !obj) {
        return references;
    }

    for (const [key, value] of Object.entries(obj)) {
        if (typeof value === 'string') {
            const matches = value.matchAll(/\$\{connectionConfig\.([^}]+)\}/g);
            for (const match of matches) {
                references.push({ path: [...path, key], key: match[1]! });
            }
        } else if (typeof value === 'object' && value) {
            references.push(...findConnectionConfigReferences(value, [...path, key]));
        }
    }

    return references;
}
