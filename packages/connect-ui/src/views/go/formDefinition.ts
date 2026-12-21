import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo } from 'react';
import * as z from 'zod';

import { jsonSchemaToZod } from '@/lib/utils';

import type { AuthModeType, GetPublicIntegration, GetPublicProvider, SimplifiedJSONSchema } from '@nangohq/types';
import type { Resolver } from 'react-hook-form';

export const formSchema: Record<AuthModeType, z.ZodObject> = {
    API_KEY: z.object({
        apiKey: z.string().min(1)
    }),
    BASIC: z.object({
        username: z.string().min(1),
        password: z.string().min(1)
    }),
    APP: z.object({}),
    NONE: z.object({}),
    OAUTH1: z.object({}),
    OAUTH2: z.object({}),
    OAUTH2_CC: z.object({
        client_id: z.string().min(1),
        client_secret: z.string().min(1),
        client_certificate: z.string().min(1).optional(),
        client_private_key: z.string().min(1).optional()
    }),
    JWT: z.object({
        // JWT is custom every time
    }),
    TWO_STEP: z.object({
        // TWO_STEP is custom every time
    }),
    TBA: z.object({
        oauth_client_id_override: z.string().min(1),
        oauth_client_secret_override: z.string().min(1),
        token_id: z.string().min(1),
        token_secret: z.string().min(1)
    }),
    BILL: z.object({
        username: z.string().min(1),
        password: z.string().min(1),
        organization_id: z.string().min(1),
        dev_key: z.string().min(1)
    }),
    SIGNATURE: z.object({
        username: z.string().min(1),
        password: z.string().min(1)
    }),
    AWS_SIGV4: z.object({
        role_arn: z.string().min(1)
    }),
    CUSTOM: z.object({}),
    MCP_OAUTH2: z.object({}),
    MCP_OAUTH2_GENERIC: z.object({}),
    INSTALL_PLUGIN: z.object({})
};

export const defaultConfiguration: Record<string, { secret: boolean; title: string; example: string }> = {
    'credentials.apiKey': { secret: true, title: 'API Key', example: 'Your API Key' },
    'credentials.username': { secret: false, title: 'User Name', example: 'Your user name' },
    'credentials.password': { secret: true, title: 'Password', example: 'Your password' },
    'credentials.pat_name': { secret: false, title: 'Personal App Token', example: 'Your PAT' },
    'credentials.pat_secret': { secret: true, title: 'Personal App Token Secret', example: 'Your PAT Secret' },
    'credentials.content_url': { secret: true, title: 'Content URL', example: 'Your content URL' },
    'credentials.client_id': { secret: false, title: 'Client ID', example: 'Your Client ID' },
    'credentials.client_secret': { secret: true, title: 'Client Secret', example: 'Your Client Secret' },
    'credentials.client_certificate': { secret: true, title: 'Client Certificate', example: 'Your Client Certificate' },
    'credentials.client_private_key': { secret: true, title: 'Private Key', example: 'Your Private Key' },
    'credentials.oauth_client_id_override': { secret: false, title: 'OAuth Client ID', example: 'Your OAuth Client ID' },
    'credentials.oauth_client_secret_override': { secret: true, title: 'OAuth Client Secret', example: 'Your OAuth Client Secret' },
    'credentials.oauth_refresh_token_override': { secret: true, title: 'Refresh Token', example: 'Your Refresh Token' },
    'credentials.token_id': { secret: true, title: 'Token ID', example: 'Your Token ID' },
    'credentials.token_secret': { secret: true, title: 'Token Secret', example: 'Token Secret' },
    'credentials.organization_id': { secret: false, title: 'Organization ID', example: 'Your Organization ID' },
    'credentials.dev_key': { secret: true, title: 'Developer Key', example: 'Your Developer Key' },
    'credentials.role_arn': { secret: false, title: 'IAM Role ARN', example: 'arn:aws:iam::123456789012:role/NangoAccessRole' },
    'credentials.issuerId': { secret: false, title: 'Issuer ID', example: 'Your Issuer ID' },
    'credentials.privateKeyId': { secret: false, title: 'Key ID', example: 'Your Key ID' },
    'credentials.privateKey': { secret: true, title: 'Private Key', example: 'Your Private Key' }
};

export type Provider = GetPublicProvider['Success']['data'];
export type Integration = GetPublicIntegration['Success']['data'];

export function useIntegrationConfigFallbackFields(provider: Provider | null): Record<string, SimplifiedJSONSchema> {
    return useMemo<Record<string, SimplifiedJSONSchema>>(() => {
        if (!provider || provider.auth_mode !== 'TWO_STEP') {
            return {};
        }
        return Object.fromEntries(
            Object.entries(provider.integration_config ?? {})
                .filter(([name]) => !(provider.credentials && name in provider.credentials))
                .map(([name, schema]) => [name, { ...schema, optional: false }])
        );
    }, [provider]);
}

export function useFormDefinition({
    provider,
    integration,
    preconfiguredParams,
    integrationConfigFallbackFields
}: {
    provider: Provider | null;
    integration: Integration | null;
    preconfiguredParams: Record<string, unknown>;
    integrationConfigFallbackFields: Record<string, SimplifiedJSONSchema>;
}) {
    return useMemo<{
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        resolver: Resolver<any>;
        shouldAutoTrigger: boolean;
        orderedFields: [string, number][];
    }>(() => {
        if (!provider) {
            return { shouldAutoTrigger: false, resolver: () => ({ values: {}, errors: {} }), orderedFields: [] };
        }

        const baseForm = formSchema[provider.auth_mode];
        const credentialsShape: Record<string, z.ZodType> = { ...baseForm.shape };

        // To order fields we use incremented int starting high because we don't know yet which fields will be sorted
        // It's a lazy algorithm that works most of the time
        const orderedFields: Record<string, number> = {};
        let hiddenFields = 0;
        let order = 99;

        // Base credentials are usually the first in the list so we start here
        for (const name of Object.keys(credentialsShape)) {
            if ((name === 'client_certificate' || name === 'client_private_key') && provider.require_client_certificate !== true) {
                continue;
            }
            if (name === 'client_secret' && provider.token_request_auth_method === 'private_key_jwt') {
                credentialsShape['client_secret'] = z.string().optional();
                continue;
            }
            order += 1;
            orderedFields[`credentials.${name}`] = order;
        }

        // Modify base form with credentials specific
        for (const [name, schema] of Object.entries({ ...provider.credentials, ...integrationConfigFallbackFields })) {
            if (schema.automated) {
                continue;
            }

            // Already set at the integration level (integration_config) — don't ask the end user for it.
            if (integration?.preconfigured_credentials?.includes(name)) {
                continue;
            }

            credentialsShape[name] = jsonSchemaToZod(schema);

            // In case the field only exists in provider.yaml (TWO_STEP)
            const fullName = `credentials.${name}`;
            if (!orderedFields[fullName]) {
                order += 1;
                orderedFields[fullName] = order;
            }
            if (schema.hidden) {
                hiddenFields += 1;
            }
        }

        // Append connectionConfig object
        const additionalFields: Record<string, z.ZodType> = {};
        for (const [name, schema] of Object.entries(provider.connection_config || [])) {
            if (schema.automated) {
                continue;
            }

            if (integration?.preconfigured_connection_config?.includes(name)) {
                continue;
            }

            additionalFields[name] = jsonSchemaToZod(schema);

            if (schema.order) {
                // If there is an order prop, it will goes before credentials
                orderedFields[`params.${name}`] = schema.order;
            } else {
                // Otherwise it's after
                order += 1;
                orderedFields[`params.${name}`] = order;
            }
            const isPreconfigured = typeof preconfiguredParams[name] !== 'undefined';
            if (isPreconfigured || schema.hidden) {
                hiddenFields += 1;
            }
        }

        const assertionOptionFields: Record<string, z.ZodType> = {};
        for (const [name, schema] of Object.entries(provider.assertion_option || [])) {
            assertionOptionFields[name] = jsonSchemaToZod(schema);

            const fullName = `assertion_option.${name}`;
            if (!orderedFields[fullName]) {
                order += 1;
                orderedFields[fullName] = order;
            }
            if (schema.hidden) {
                hiddenFields += 1;
            }
        }

        if (provider.auth_mode === 'OAUTH2' && Object.keys(preconfiguredParams).length > 0) {
            // For OAUTH2, allow users to override client credentials if preconfigured with empty values
            const allowedOverrides = ['oauth_client_id_override', 'oauth_client_secret_override', 'oauth_refresh_token_override'];
            for (const key of allowedOverrides) {
                if (key in preconfiguredParams && !additionalFields[key] && !(key in credentialsShape)) {
                    credentialsShape[key] = z.string().optional();
                    order += 1;
                    orderedFields[`credentials.${key}`] = order;
                }
            }
        }

        // Only add objects if they have something otherwise it breaks react-form
        const fields = z.object({
            ...(Object.keys(credentialsShape).length > 0 ? { credentials: z.object(credentialsShape) } : {}),
            ...(Object.keys(additionalFields).length > 0 ? { params: z.object(additionalFields) } : {}),
            ...(Object.keys(assertionOptionFields).length > 0 ? { assertion_option: z.object(assertionOptionFields) } : {})
        });

        const fieldCount =
            (fields.shape.credentials ? Object.keys(fields.shape.credentials.shape).length : 0) +
            (fields.shape.params ? Object.keys(fields.shape.params?.shape).length : 0) +
            (fields.shape.assertion_option ? Object.keys(fields.shape.assertion_option.shape).length : 0);
        const resolver = zodResolver(fields);
        return {
            shouldAutoTrigger: fieldCount - hiddenFields <= 0,
            resolver,
            orderedFields: Object.entries(orderedFields).sort((a, b) => (a[1] < b[1] ? -1 : 1))
        };
    }, [provider, integration, preconfiguredParams, integrationConfigFallbackFields]);
}
