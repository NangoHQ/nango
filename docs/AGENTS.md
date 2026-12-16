# Docs guidance for AI agents

This is the source of truth for docs-agent guidance. `CLAUDE.md` imports this file so shared instructions stay in one place.

## Start from latest master

Before creating a docs worktree or branch, fetch `origin` and base the work on the latest `origin/master`. If a branch already exists, rebase it onto current `origin/master` before opening or updating a pull request, and resolve conflicts locally before pushing.

## Validate links after every change that touches URLs or anchors

Run `mintlify broken-links` from `docs/` before pushing any change that:
- renames, moves, or deletes a page
- changes a heading (anchors are derived from heading text)
- updates internal `/...` links

The scan must end with `success no broken links found`

## Preview docs from the docs directory

When asked for a docs preview, run Mintlify directly from the workspace's `docs/` directory:

```bash
cd docs
mintlify dev
```

## Keep LLM docs indexes generated

`llms.txt` and `llms-full.txt` are custom generated files that override Mintlify's defaults.

When changing docs navigation, renaming or moving docs pages, editing core docs pages, or changing provider docs metadata, run:

```bash
npm run docs:generate:llms
```

The generator reads `docs/docs.json`, page frontmatter, and `packages/providers/providers.yaml`. It keeps `llms.txt` focused on core docs, keeps provider-specific pages out of `llms-full.txt`, and lists provider slugs in a catalog table at the end of `llms-full.txt`. The API catalog agents should use is `https://nango.dev/api-integrations.md`, which the website builds.

The list of APIs with a Nango-managed OAuth app in `guides/auth/overview.mdx` is the generated snippet `snippets/generated/managed-oauth-apps.mdx`, built from `nango_managed_app` in `packages/providers/providers.yaml`. Don't edit it by hand. `npm run docs:generate:llms` regenerates it. CI also does this on PRs from branches in this repo, but not on PRs from forks. `llms-full.txt` inlines snippets that core pages import, as long as they're used as `<Name />` with no props.

## Prefix docs PR titles with `docs:`

Pull requests that only change docs must have a PR title prefixed with `docs:`.
Do not add `[codex]` or any other prefix before `docs:`; docs PR title checks require `docs:` to be the first characters of the title.

Docs pull requests should be ready for review by default. Only open a draft PR when the user explicitly asks for one or the change is intentionally incomplete.

## Use sentence case for docs titles

Use sentence case for page titles, sidebar titles, card titles, and headings. Keep proper nouns and initialisms in their standard casing, such as Nango, MCP, API, OAuth, CI/CD, and GDPR.

## Use periods only for full sentences

End complete prose sentences with a period. Omit periods after headings, labels, and fragments, including short table entries and list items. Write short frontmatter descriptions as standalone phrases without a final period, even when they start with a verb.

Keep punctuation consistent within each list. Use periods when every item is a complete sentence and omit them when the items are short phrases or labels. If a list mixes sentences and fragments and the wording needs to stay as written, omit the trailing periods throughout.

## Use HTTP APIs in agent instructions

In "For agents" accordions and other coding-agent-specific instructions, prefer Nango's HTTP APIs over backend SDK snippets. Coding agents can translate HTTP examples into the user's stack, and API examples avoid assuming a specific language or package.

When an agent instruction calls the Nango API, include or reference Nango API authentication: the user must create/sign into a Nango account, provide a Nango Environment API key from **Environment Settings > API Keys**, and send it as `Authorization: Bearer <NANGO-API-KEY>`. Mention the required scopes when a scoped Environment API key can be used instead of the default full-access key. For account-level APIs, use an Account API key from [Account API keys](https://app.nango.dev/api-keys).

Use **Environment API key** when you mean an environment-scoped key, and **Account API key** when you mean an account-scoped key. Prefer the shorter term "API key" only when the type is already clear from context. Avoid legacy key terminology in docs or examples, except when referencing exact current CLI environment variables such as `NANGO_SECRET_KEY_<ENV_NAME>`. In those cases, explain that the variable stores a Nango Environment API key.

## Keep link maintenance tightly scoped

When asked to update docs links, only edit links. In application or package code, a docs-link change must be limited to replacing the URL string itself. Do not make type changes, formatting changes, lint fixes, refactors, or behavior changes while touching links.

The only legitimate reason for a docs task to edit application or package code is to update docs URLs, or to set `nango_managed_app` in `packages/providers/providers.yaml` when an API gets a Nango-managed OAuth app. When that happens, run `npx prettier --check <changed-code-files>` before pushing to catch formatting changes caused by longer or shorter URLs.

Generated docs output must stay out of link-only PRs unless the user explicitly asks to include it. If a generator needs changes, update the generator or source metadata and leave the generated files for a separate generation PR.

## Reference dashboard tabs by name, not URL

When guiding readers to a tab in the Nango dashboard, reference the tab by its visible name instead of linking to a dashboard URL. Dashboard URLs include the environment, and that environment is not predictable across accounts.

## Start body headings at H2

Mintlify renders the frontmatter `title` as the page's only H1. Never add an H1 (`# Heading`) to an MDX body — it produces a second H1, which breaks the document outline for screen readers and SEO. Body sections start at `##` and nest from there without skipping a level.

Do not repeat the page title as a body heading either. If a page opens with a heading that restates its `title`, delete the heading rather than demoting it.

After creating or editing docs pages, scan the files you touched:

```bash
rg -n '^# ' <changed-mdx-files>
```

Every hit is either a body H1 to fix or a `#` comment inside a fenced code block, which must be left alone. When demoting a heading that has `##` children, demote the children too so the hierarchy stays intact.

Heading anchors are derived from heading text, not level, so changing a heading's level keeps its anchor. Deleting or retitling one does not — see the link validation section above.

## Never use `{#anchor}` heading-id syntax

Mintlify's MDX parser treats `{...}` as a JavaScript expression and chokes on `#` inside it. A single `## Heading {#anchor}` anywhere in the docs aborts `mintlify broken-links` for the **entire site** before it can scan for actual broken links.

To pin an anchor to a heading, use an inline HTML anchor on the line above:

```mdx
<a id="my-anchor"></a>
## My heading
```

Browsers honor `id` attributes for fragment scrolling identically to heading-generated IDs.

## Use semantic IDs for guide steps

In Getting started and Guides pages, add semantic `id` props to `<Step>` components so support and sales can deep link to specific setup actions:

```mdx
<Step id="add-callback-url" title="Add the callback URL">
```

IDs must describe the stable action or outcome, not the current step number or exact title. For example, use `add-callback-url`, `configure-scopes`, or `generate-session-token`, not `step-3`. If a step is reordered or retitled but the action still exists, keep the same ID and move it with the action.

## Re-run link rewrites after pulling/merging master

After every pull/merge that touches `docs/`, re-run the same sed against `docs/**/*.mdx` to bring newly imported files in line with the rename. `mintlify broken-links` may not flag these as hard failures if the old paths are kept alive via `redirects` in `docs.json` — they'll resolve via the redirect, but they're stale and should point at the canonical destination.

## Documentation tab structure

Keep the documentation tab organized around the reader's journey and the ownership of each topic.

### Getting started

Getting started is the first experience with Nango. Keep it minimal, low friction, and optimized for simplicity and conviction.

- **Introduction** — explain Nango in the simplest possible way. Help readers understand what Nango is and why it matters without technical depth.
- **Quick start** — show how Nango works at a high level and create the "wow" moment quickly. Favor a smooth path over completeness.

Do not overload Getting started with edge cases, limits, architecture details, or exhaustive implementation guidance. Link out to Guides and Reference for depth.

### Guides

Guides are the home for practical technical content and customer-orientation content. They should help readers understand Nango's primitives, platform behavior, constraints, and implementation paths.

Use these ownership rules:

- **Auth** — technical guides specific to Nango Auth, connection flows, auth configuration, credentials, provider setup, and auth-specific behavior.
- **Functions** — technical guides specific to Nango Functions. This includes building, testing, deploying, CI/CD, sync functions, tools, webhook functions, event functions, tool calling, data validation, checkpoints, records cache, and other function-only concerns.
- **Platform** — technical guides for concepts common to Auth and Functions. This includes environments, observability, limits, security, self-hosting, webhook forwarding, and webhooks received from Nango.
- **Use cases** — orientation and routing pages only. Start from the customer's problem or investigation context, explain when Nango is useful, and point to the right primitives, guides, and references. Use cases can lightly pitch the value, but they should not contain step-by-step implementation details or become the technical source of truth.

When deciding where content belongs, ask whether it is specific to Auth, specific to Functions, or common to both. Specific content belongs under the relevant primitive; shared platform behavior belongs under Platform.

Examples:

- Webhook forwarding belongs under Platform.
- Webhook functions belong under Functions.
- Webhooks received from Nango belong under Platform.
- Sync functions, tools, event functions, CI/CD, testing, and data validation belong under Functions.

General functions guides may mention a concept (e.g. checkpoints) but should link to the dedicated page rather than duplicating the explanation.

### Reference

Reference is the code-adjacent surface area: API endpoints, SDK methods, method signatures, schemas, parameters, return values, events, and other exact interfaces Nango exposes.

Reference should be precise and easy to scan. Guides should link to Reference for exact details, and Reference can link back to Guides when a concept needs explanation or an end-to-end implementation path.

## Terminology: use function type names

Use `function` / `functions` as the main term throughout the docs. Nango Functions are the core primitive; avoid positioning deprecated actions and syncs as separate top-level primitives.

Use specific function type names only when the distinction matters for implementation, navigation, or exact API/SDK fields. For example, a quickstart can say "call the function" while a deprecated action reference still uses the literal `action_name` field required by its API.

Use these names for function types:
- **Sync functions** — functions that keep external API data fresh and typically persist records.
- **Tools** — HTTP-triggered functions your app, backend job, or agent calls on demand. Define them with `createTool` and call them with `callTool` or the tool-call API.
- **Webhook functions** — functions that process external API webhooks inside Nango.
- **Event functions** — functions that run on Nango connection lifecycle events.

Prefer canonical function type names over labels based on trigger mechanics.

Actions are deprecated. Keep only a compact legacy compatibility reference for existing users, clearly marked deprecated and linked to tools and migration guidance. Use tools in all new guides and examples. Preserve exact legacy API fields, scope names, and historical examples where necessary for compatibility.

Changelog entries are immutable. Do not rewrite them or add deprecation notices to historical entries.

## Glossary

Keep this glossary current as docs terminology evolves.

- **Template** — a pre-built function definition used to pull or deploy a function. Use **catalog tool** for a live tool served by Nango; use **sync template** for a pre-built sync that must be enabled.
- **Catalog tool** — a Nango-maintained tool available out of the box and updated automatically. Prefer catalog tools for agentic workflows such as MCP, where the agent can discover the current schema. Do not treat them as stable contracts for deterministic application code; pull and deploy the tool when you need ownership and stability.
- **Sync template** — a Nango-maintained sync function that must be enabled before it runs.
- **Template use case** — marketing-facing term for the business need a template function solves. Use this before readers are familiar with Nango Functions.
- **Nango-managed OAuth app** — a pre-approved OAuth app that Nango registers with a provider, selectable when creating an integration. Nango-managed OAuth apps are production-ready: never describe them as test-only or as something to replace before going live. Registering your own app is optional; [Nango-managed OAuth apps](/guides/auth/overview#nango-managed-oauth-apps) owns the tradeoffs. Avoid "test OAuth app", "Nango-provided credentials for testing", and "production credentials" (meaning your own app). Which APIs have one is listed in [APIs with a Nango-managed OAuth app](/guides/auth/overview#apis-with-a-nango-managed-oauth-app); that list is generated from `nango_managed_app` in `packages/providers/providers.yaml`, so set the flag and update the API's page together.

## Content style

- Short paragraphs, clear headings, direct instructions, minimal correct examples.
- No walls of text, long generic intros, endless bullet lists, vague marketing language, AI-generated filler, or overexplaining obvious concepts.
- Do not repeat the same explanation across multiple pages — pick one owner and link from everywhere else.
- Use cases may have a light orientation tone but must stay concrete.
- Technical guides must be precise, practical, and compact.
- Write for developers who want signal. Optimize for specificity, clarity, and insight, not fancy wording.
- Use the most compact, simple phrasing that still preserves the technical point, similar to Paul Graham's essays.
- Prefer concrete details over generic claims. Prefer technical detail over marketing language. Prefer real examples over abstractions.
- Avoid theoretical claims unless they are tied to a real implementation detail, API behavior, limit, example, or tradeoff.
- After drafting copy, review it with these questions:
  - Is this specific enough?
  - Would a developer learn something from this?
  - Does this include real details, or just polished wording?
- Copy is strong if it would still be useful with imperfect English. Copy is weak if it relies on polished wording to sound good.

## Agent accordions

In step-by-step technical guides, add an agent-focused accordion where there is a real programmatic alternative to a dashboard step. These help agents or users implementing things programmatically.

An accordion should contain:
- The programmatic API or CLI alternative to the dashboard step
- Relevant references (API paths, CLI commands, SDK methods)
- Required arguments or configuration details
- Important implementation notes

Use `For agents` as the accordion title. Do not add emojis or other decoration to agent accordion titles.

Do not add agent accordions mechanically on every page — only where a genuine programmatic path exists and an agent would need the extra references to complete the step correctly.

## Workflow for restructuring docs

When restructuring docs, work in structured passes:

1. **Audit** — map existing pages, identify misplaced content, flag likely broken links and anchors.
2. **Propose structure** — define new page names and content ownership before editing.
3. **Move and rewrite** — relocate technical content into functions guides; rewrite use cases as orientation pages.
4. **Technical accuracy** — verify every code snippet: imports, function names, CLI commands, API paths, config fields. Check against the codebase. Do not guess provider-specific behavior; if uncertain, remove, simplify, or leave a `TODO`.
5. **Completeness** — ensure every step-by-step guide is end-to-end with no missing steps.
6. **Information architecture** — confirm use cases link to functions guides and nothing is duplicated.
7. **Links and anchors** — update all internal links and anchors after any rename or move; run `mintlify broken-links`.
8. **Final quality** — read through for style, accuracy, and completeness.

Before the final pass, compare against the live docs at `https://nango.dev/docs` to confirm no useful information was lost.
