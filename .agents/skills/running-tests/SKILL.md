---
name: running-tests
description: Use when running tests in the Nango monorepo - knows unit vs integration configs, vitest commands, Docker setup, and common test patterns
---

# Running Tests in Nango

## Overview

Nango uses Vitest with three separate configs for unit, integration, and CLI tests. Getting the config wrong silently runs zero tests.

## Quick Reference

| Type | Command | File pattern |
|------|---------|-------------|
| Unit | `npm run test:unit` | `*.unit.test.ts` |
| Integration | `npm run test:integration` | `*.integration.test.ts` |
| CLI | `npm run test:cli` | `*.unit.cli-test.ts` |
| All | `npm run test` | all patterns |

## Running Specific Tests

```bash
# Single integration test file
npm run test:integration -- packages/server/lib/controllers/v1/team/getTeam.integration.test.ts

# Single unit test file
npm run test:unit -- packages/server/lib/authz/permissions.unit.test.ts

# Pattern match
npm run test:integration -- -t "should be protected"
```

All commands run from the **repo root**.

## Before Running Tests

**Always install dependencies first** — `npm install` after pulling changes or switching branches, `npm ci` in a fresh worktree. Missing deps cause import errors that look like code issues.

## Integration Test Requirements

- **Docker required**: Global setup (`tests/setup.ts`) starts PostgreSQL, Elasticsearch, ActiveMQ, and Redis via testcontainers
- Tests run **sequentially** (`fileParallelism: false`, `singleFork: true`)
- Timeout: 20 seconds per test
- Environment: `FLAG_AUTH_ROLES_ENABLED=true`, timezone UTC

## Writing Integration Tests

```typescript
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seeders } from '@nangohq/shared';
import { runServer, shouldBeProtected, shouldRequireQueryEnv } from '../../../../utils/tests.js';

const route = '/api/v1/endpoint';
let api: Awaited<ReturnType<typeof runServer>>;

describe(`GET ${route}`, () => {
    beforeAll(async () => {
        api = await runServer(); // Starts Express + runs all migrations
    });
    afterAll(() => { api.server.close(); });

    it('should be protected', async () => {
        const res = await api.fetch(route, { method: 'GET', query: { env: 'dev' } });
        shouldBeProtected(res);
    });
});
```

**Key utilities** (`packages/server/lib/utils/tests.ts`):
- `runServer()` — starts Express with DB migrations
- `shouldBeProtected(res)` — asserts 401
- `shouldRequireQueryEnv(res)` — asserts 400 missing env
- `authenticateUser(api, user, password)` — returns session cookie (use for endpoints needing `res.locals.user`)
- `isSuccess(json)` / `isError(json)` — response type guards

**Seeders** (`@nangohq/shared`):
- `seeders.seedAccountEnvAndUser()` — creates account, environment, user, secret key

## Template Catalog in Tests

Unit and integration tests read a small fixture catalog (`tests/catalog/providers.ts`), not the `catalog.json` integration-templates writes into `packages/shared`: a global setup (`tests/catalog/setup.ts`) writes it to a temporary directory, and a setup file (`tests/catalog/store.ts`) mocks the catalog store to read it. integration-templates renames and removes real templates, so a test that names one breaks when it does.

- Name fixture templates (`github` `issues` and `create-issue`, `replicate` `get-model`, ...) and assert literal values, not values recomputed from the catalog.
- Need a template the fixture lacks? Add it to `tests/catalog/providers.ts`, saying why beside it.
- Testing the store module itself? Call `vi.unmock('./store.js')`, as `store.unit.test.ts` does.
- Checks of the real catalog go in `packages/shared/lib/services/catalog/published.unit.test.ts`, reading it through `new CatalogStore({ dir: PUBLISHED_CATALOG_DIR, ... })`.

## Custom Matchers

Available in all tests via `tests/setupFiles.ts`:
- `toBeIsoDate()`, `toBeIsoDateTimezone()`, `toBeUUID()`, `toBeSha256()`
- `toBeWithinMs(expected, toleranceMs)`

## Common Mistakes

| Mistake | Symptom | Fix |
|---------|---------|-----|
| Wrong config for integration tests | 0 tests found | Use `npm run test:integration` not `npm run test:unit` |
| Using bearer token for session endpoints | 401 errors | Use `authenticateUser()` + session cookie |
| Running from package dir | Config not found | Always run from repo root |
| Docker not running | Connection refused | Integration tests need Docker for testcontainers |
| Missing `query: { env: 'dev' }` | 400 invalid query | Most endpoints require env query param |
