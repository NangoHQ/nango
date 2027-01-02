import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import yaml from 'js-yaml';
import { describe, expect, it } from 'vitest';

import { loadProvidersYaml } from '../lib/index.js';

const providersYamlPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../providers.yaml');

describe('loadProvidersYaml', () => {
    it('drops nango_managed_app from every provider', () => {
        const raw = yaml.load(fs.readFileSync(providersYamlPath, 'utf8')) as Record<string, Record<string, unknown>>;
        expect(raw['microsoft']?.['nango_managed_app']).toBe(true);
        expect(raw['microsoft-ads']?.['nango_managed_app']).toBe(false);

        const providers = loadProvidersYaml();

        expect(providers?.['microsoft']).not.toHaveProperty('nango_managed_app');
        expect(providers?.['microsoft-ads']).not.toHaveProperty('nango_managed_app');
        const withFlag = Object.keys(providers ?? {}).filter((key) => providers?.[key] && 'nango_managed_app' in providers[key]);
        expect(withFlag).toEqual([]);
    });
    it('accepts current and legacy Odoo API key formats', () => {
        const providers = loadProvidersYaml();
        const pattern = providers?.['odoo-api-key']?.credentials?.apiKey?.pattern;
        expect(pattern).toBeDefined();
        const regex = new RegExp(pattern!);
        const hex = '0123456789abcdef0123456789abcdef01234567';
        expect(regex.test(hex)).toBe(true);
        expect(regex.test(`${hex}_oak`)).toBe(true);
        expect(regex.test(`ro_${hex}_oak`)).toBe(true);
        expect(regex.test(`ro_${hex}`)).toBe(true);
        expect(regex.test('g'.repeat(40))).toBe(false);
        expect(regex.test(`${hex.slice(0, 39)}_oak`)).toBe(false);
        expect(regex.test(`ro_${hex}_oakx`)).toBe(false);
        expect(regex.test('')).toBe(false);
    });
});
