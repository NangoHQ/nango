Use `npm` as the project package manager.
Install a fresh clone or worktree with `npm ci`, not `npm install`: `npm install` into an empty `node_modules` rewrites `package-lock.json`. After that, run `npm run prepare` to install Husky git hooks.

## Agent instruction files

Every `AGENTS.md` needs a `CLAUDE.md` beside it, because Claude Code loads a folder's `CLAUDE.md` but not its `AGENTS.md`. Make it a symlink: `ln -s AGENTS.md CLAUDE.md`. Use a real `CLAUDE.md` that imports `@AGENTS.md`, as `docs/` does, only when Claude needs instructions other agents shouldn't get.

## Linting & formatting

Linting uses **oxlint** — `npm run lint` (and `npm run lint:fix`), configured in `.oxlintrc.json`. Type-aware rules run via `oxlint-tsgolint`, which resolves types from source, so no `ts-build`/`dist` is needed first. Formatting is **Prettier** — `npm run format` (CI checks it via `npm run format:check`).

For inline editor diagnostics, install the oxlint extension: VS Code / Cursor → `oxc.oxc-vscode`; JetBrains → the `oxc` plugin; Neovim/Emacs/Helix/Sublime → any LSP client via `oxlint --lsp`. The ESLint extension will no longer show diagnostics.

## Product analytics

Every analytics event the webapp, server or CLI sends is defined in `packages/types/lib/analytics/catalogue.ts`. To add, rename or remove one, use the `managing-analytics-events` skill.

## Running Nango locally

For full local dev setup (Docker, service URLs, auth flows, troubleshooting), use the `running-and-testing-locally` skill.

## Running the webapp dev server

### Multiple worktrees (local backend)

Run `npm run dev -w packages/webapp` from each worktree. Vite picks the next free port (3000 → 3001 → 3002 …) and each dashboard calls the local backend at `localhost:3003` directly — the API's dev CORS trusts any `localhost` port, so no proxy or `apiUrl` rewrite is needed. Only `/env.js` is proxied so `window._env` loads same-origin.

### Multiple local stacks

To run a second API from a worktree that changes the backend, give it a slot. Slot `N` moves every port to the `3000 + N×100` block: webapp `3N00`, API `3N03`, Connect UI `3N09`.

```bash
NANGO_DEV_SLOT=1 npm run dev:watch:web
```

All slots share the Docker services, so they use the same database. `dev:watch:apps` and `dev:watch:headless` also accept a slot, but a second jobs and orchestrator on that database share the task queue with slot 0, so a sync or action can run on either stack's code. OAuth apps registered with a `localhost:3003` callback only work on slot 0.

### Remote API

Pass `REMOTE_API=<env>` to proxy all API traffic to a live backend instead. No local backend needed.

```bash
REMOTE_API=dev npm run dev -w packages/webapp       # https://api-development.nango.dev
REMOTE_API=staging npm run dev -w packages/webapp   # https://api-staging.nango.dev
REMOTE_API=prod npm run dev -w packages/webapp      # https://api.nango.dev
```

## Gated features

A feature an account, instance or role can't use stays visible in the dashboard and explains why. Follow the "Gated features" section in `packages/webapp/AGENTS.md`.

## Design system

`@nangohq/design-system` components (`Button`, `IconButton`, …) own their styling. In any package that consumes the design system (webapp, …), **don't override it with `className` or `style`** — a lint rule (`react/forbid-component-props`) flags these props where the design system is used. Instead:

- Use the component's `variant`/`size` and other props.
- Put layout (margin, positioning, width) on a **wrapper element**, not the component.
- Need a look no prop covers? Add a variant to the design system — see `packages/design-system/AGENTS.md`.

Full guidance: `packages/design-system/stories/StylingAndCustomization.mdx`
