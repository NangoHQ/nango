import fs from 'node:fs/promises';

import yaml from 'js-yaml';

interface ProviderEntry {
    display_name: string;
    docs: string;
    nango_managed_app?: boolean;
}

const providersPath = 'packages/providers/providers.yaml';
const overviewPath = 'docs/guides/auth/overview.mdx';
const docsBaseUrl = 'https://nango.dev/docs';
const startMarker = '{/* generated:managed-oauth-apps:start */}';
const endMarker = '{/* generated:managed-oauth-apps:end */}';

const providers = yaml.load(await fs.readFile(providersPath, 'utf-8')) as Record<string, ProviderEntry>;

// Read the flag on each entry as written: an alias doesn't share its parent's managed app.
const apps = Object.entries(providers)
    .filter(([, provider]) => provider.nango_managed_app === true)
    .map(([key, provider]) => ({ name: provider.display_name, route: toDocsRoute(key, provider.docs) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));

const list = [
    `<Accordion title="List of APIs with a Nango-managed OAuth app (${apps.length})">`,
    ...apps.map((app) => `- [${app.name}](${app.route})`),
    '</Accordion>'
].join('\n');

const overview = await fs.readFile(overviewPath, 'utf-8');
const start = overview.indexOf(startMarker);
const end = overview.indexOf(endMarker);
const hasDuplicateMarker = overview.indexOf(startMarker, start + 1) !== -1 || overview.indexOf(endMarker, end + 1) !== -1;
if (start === -1 || end === -1 || end < start || hasDuplicateMarker) {
    throw new Error(`Expected one "${startMarker}" followed by one "${endMarker}" in ${overviewPath}`);
}

await fs.writeFile(overviewPath, `${overview.slice(0, start + startMarker.length)}\n${list}\n${overview.slice(end)}`, 'utf-8');

console.log(`Generated the list of ${apps.length} APIs with a Nango-managed OAuth app in ${overviewPath}`);

function toDocsRoute(key: string, docs: string): string {
    if (!docs.startsWith(`${docsBaseUrl}/`)) {
        throw new Error(`${key}: expected "docs" to start with ${docsBaseUrl}/, got ${docs}`);
    }
    return docs.slice(docsBaseUrl.length);
}
