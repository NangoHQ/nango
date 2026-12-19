import fs from 'node:fs/promises';

import yaml from 'js-yaml';

interface ProviderEntry {
    display_name: string;
    docs?: string;
    nango_managed_app?: boolean;
}

const providersPath = 'packages/providers/providers.yaml';
const snippetPath = 'docs/snippets/generated/managed-oauth-apps.mdx';
const docsBaseUrl = 'https://nango.dev/docs';

const providers = yaml.load(await fs.readFile(providersPath, 'utf-8')) as Record<string, ProviderEntry>;

// Read the flag on each entry as written: an alias doesn't share its parent's managed app.
const apps = Object.entries(providers)
    .filter(([, provider]) => provider.nango_managed_app === true)
    .map(([key, provider]) => ({ name: provider.display_name, route: toDocsRoute(key, provider.docs) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));

const snippet = [
    `<Accordion title="List of APIs with a Nango-managed OAuth app (${apps.length})">`,
    ...apps.map((app) => `- [${app.name}](${app.route})`),
    '</Accordion>',
    ''
].join('\n');

await fs.writeFile(snippetPath, snippet, 'utf-8');

console.log(`Generated the list of ${apps.length} APIs with a Nango-managed OAuth app in ${snippetPath}`);

function toDocsRoute(key: string, docs: string | undefined): string {
    if (!docs?.startsWith(`${docsBaseUrl}/`)) {
        throw new Error(`${key}: expected "docs" to start with ${docsBaseUrl}/, got ${docs}`);
    }
    return docs.slice(docsBaseUrl.length);
}
