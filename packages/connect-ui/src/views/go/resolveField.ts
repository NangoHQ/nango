import { defaultConfiguration } from './formDefinition';

import type { Integration, Provider } from './formDefinition';
import type { SimplifiedJSONSchema } from '@nangohq/types';

export type FieldMode = 'hidden' | 'readonly' | 'editable';
export type FieldKind = 'select' | 'textarea' | 'secret' | 'text';

export interface ResolvedField {
    name: string;
    key: string;
    mode: FieldMode;
    kind: FieldKind;
    label: string;
    placeholder: string;
    description?: string;
    optional: boolean;
    prefix?: string;
    suffix?: string;
    options: string[];
    defaultValue: unknown;
}

const OAUTH_OVERRIDE_KEYS = ['oauth_client_id_override', 'oauth_client_secret_override', 'oauth_refresh_token_override'];
const MULTILINE_KEYS = ['privateKey', 'client_private_key', 'client_certificate'];
const POPUP_AUTH_MODES: Provider['auth_mode'][] = ['OAUTH1', 'CUSTOM', 'APP', 'MCP_OAUTH2', 'MCP_OAUTH2_GENERIC', 'INSTALL_PLUGIN'];

export function opensPopup(provider: Provider): boolean {
    if (provider.auth_mode === 'OAUTH2') {
        return !provider.installation;
    }
    return POPUP_AUTH_MODES.includes(provider.auth_mode);
}

function fieldMode({
    provider,
    key,
    definition,
    isPreconfigured,
    preconfiguredValue
}: {
    provider: Provider;
    key: string;
    definition: SimplifiedJSONSchema | undefined;
    isPreconfigured: boolean;
    preconfiguredValue: unknown;
}): FieldMode {
    if (definition?.hidden || definition?.automated) {
        return 'hidden';
    }
    if (!isPreconfigured) {
        return 'editable';
    }
    if (OAUTH_OVERRIDE_KEYS.includes(key)) {
        // An empty override in the session asks the end user to provide their own OAuth app.
        return provider.auth_mode === 'OAUTH2' && preconfiguredValue === '' ? 'editable' : 'hidden';
    }
    return 'readonly';
}

function fieldKind(key: string, definition: SimplifiedJSONSchema | undefined, secret: boolean): FieldKind {
    if (definition?.enum && definition.enum.length > 0) {
        return 'select';
    }
    if (MULTILINE_KEYS.includes(key)) {
        return 'textarea';
    }
    if (secret) {
        return 'secret';
    }
    return 'text';
}

function initialValue(definition: SimplifiedJSONSchema | undefined, optional: boolean): unknown {
    if (definition?.default_value !== undefined) {
        return definition.default_value;
    }
    if (definition?.hidden) {
        return undefined;
    }
    if (definition?.enum && !optional) {
        return definition.enum[0];
    }
    return '';
}

export function resolveField({
    name,
    provider,
    integration,
    preconfiguredParams,
    integrationConfigFallbackFields
}: {
    name: string;
    provider: Provider;
    integration: Integration;
    preconfiguredParams: Record<string, unknown>;
    integrationConfigFallbackFields: Record<string, SimplifiedJSONSchema>;
}): ResolvedField {
    const [type, key] = name.split('.') as ['credentials' | 'params' | 'assertion_option', string];
    let definition: SimplifiedJSONSchema | undefined;
    if (type === 'credentials') {
        definition = provider.credentials?.[key] ?? integrationConfigFallbackFields[key];
    } else {
        definition = provider[type === 'params' ? 'connection_config' : 'assertion_option']?.[key];
    }
    const base = defaultConfiguration[name];
    const labelOverride = type === 'credentials' ? integration.credentials_label?.[key] : undefined;
    const source = type === 'credentials' ? {} : preconfiguredParams;
    const isPreconfigured = typeof source[key] !== 'undefined';
    const optional = definition?.optional === true;
    const secret = Boolean(definition?.secret || base?.secret);
    const mode = fieldMode({ provider, key, definition, isPreconfigured, preconfiguredValue: source[key] });

    return {
        name,
        key,
        mode,
        kind: fieldKind(key, definition, secret),
        label: labelOverride || definition?.title || base?.title || key,
        placeholder: labelOverride ? '' : definition?.example || definition?.title || base?.example || '',
        description: labelOverride ? undefined : definition?.description,
        optional,
        prefix: definition?.prefix,
        suffix: definition?.suffix,
        options: definition?.enum ?? [],
        defaultValue: isPreconfigured ? source[key] : initialValue(definition, optional)
    };
}
