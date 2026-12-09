import { describe, expect, it } from 'vitest';

import { opensPopup, resolveField } from './resolveField';

import type { Integration, Provider } from './formDefinition';
import type { SimplifiedJSONSchema } from '@nangohq/types';

function schema(overrides: Partial<SimplifiedJSONSchema>): SimplifiedJSONSchema {
    return { type: 'string', title: 'Field', description: '', order: 0, automated: false, ...overrides };
}

function provider(overrides: Partial<Provider>): Provider {
    return { auth_mode: 'API_KEY', ...overrides } as Provider;
}

const integration = { unique_key: 'acme', credentials_label: {} } as unknown as Integration;

function resolve(name: string, p: Provider, preconfiguredParams: Record<string, unknown> = {}) {
    return resolveField({ name, provider: p, integration, preconfiguredParams, integrationConfigFallbackFields: {} });
}

describe('resolveField', () => {
    it('keeps a pre-filled connection param visible but read-only', () => {
        const field = resolve('params.subdomain', provider({ connection_config: { subdomain: schema({ title: 'Subdomain' }) } }), { subdomain: 'acme' });

        expect(field).toMatchObject({ mode: 'readonly', defaultValue: 'acme', label: 'Subdomain' });
    });

    it('hides fields the provider marks hidden or automated', () => {
        const p = provider({ connection_config: { a: schema({ hidden: 'true' }), b: schema({ automated: true }) } });

        expect(resolve('params.a', p).mode).toBe('hidden');
        expect(resolve('params.b', p).mode).toBe('hidden');
    });

    it('asks for an OAuth override only when the session leaves it empty', () => {
        const p = provider({ auth_mode: 'OAUTH2' });

        expect(resolve('params.oauth_client_id_override', p, { oauth_client_id_override: '' }).mode).toBe('editable');
        expect(resolve('params.oauth_client_id_override', p, { oauth_client_id_override: 'abc' }).mode).toBe('hidden');
    });

    it('picks the control from the field definition', () => {
        const p = provider({
            auth_mode: 'JWT',
            credentials: { privateKey: schema({ secret: true }), region: schema({ enum: ['us', 'eu'] }), token: schema({ secret: true }) }
        });

        expect(resolve('credentials.privateKey', p).kind).toBe('textarea');
        expect(resolve('credentials.region', p)).toMatchObject({ kind: 'select', defaultValue: 'us' });
        expect(resolve('credentials.token', p).kind).toBe('secret');
    });

    it('leaves an optional select empty', () => {
        const field = resolve('credentials.region', provider({ credentials: { region: schema({ enum: ['us', 'eu'], optional: true }) } }));

        expect(field).toMatchObject({ optional: true, defaultValue: '' });
    });
});

describe('opensPopup', () => {
    it('opens a pop-up for OAuth unless the provider installs through a pre-built app', () => {
        expect(opensPopup(provider({ auth_mode: 'OAUTH2' }))).toBe(true);
        expect(opensPopup(provider({ auth_mode: 'OAUTH2', installation: 'outbound' } as Partial<Provider>))).toBe(false);
        expect(opensPopup(provider({ auth_mode: 'API_KEY' }))).toBe(false);
    });
});
