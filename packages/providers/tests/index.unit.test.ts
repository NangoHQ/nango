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

    it('accepts both mart_ and legacy ull_ keys for MartLLM', () => {
        const raw = yaml.load(fs.readFileSync(providersYamlPath, 'utf8')) as Record<string, { credentials?: { apiKey?: { pattern?: string } } }>;
        const pattern = raw['martllm']?.credentials?.apiKey?.pattern;
        expect(pattern).toBeDefined();
        const regex = new RegExp(pattern ?? '');

        expect(regex.test(`mart_${'a'.repeat(43)}`)).toBe(true);
        expect(regex.test(`ull_${'b'.repeat(24)}`)).toBe(true);
        expect(regex.test('sk_invalid')).toBe(false);
    });
});
