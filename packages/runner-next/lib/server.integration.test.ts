import { once } from 'node:events';
import http from 'node:http';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from './server.js';

import type { PostRunnerTasks, PutTask } from '@nangohq/types';
import type { Server } from 'node:http';

const jobs = vi.hoisted(() => ({ url: '' }));

vi.mock('./env.js', async () => {
    const { fileURLToPath } = await import('node:url');
    return {
        envs: {
            get JOBS_SERVICE_URL() {
                return jobs.url;
            }
        },
        coderunnerPath: fileURLToPath(new URL('../../runner-coderunner/dist/main.js', import.meta.url))
    };
});

interface Report {
    method: string | undefined;
    authorization: string | undefined;
    body: PutTask['Body'];
}

function urlOf(srv: Server): string {
    const address = srv.address();
    if (!address || typeof address === 'string') {
        throw new Error('Server has no port');
    }
    return `http://localhost:${address.port}`;
}

async function close(srv: Server): Promise<void> {
    srv.closeAllConnections();
    await new Promise((resolve) => srv.close(resolve));
}

function buildTask(taskId: string, execBody: string): PostRunnerTasks['Body'] {
    return {
        taskId,
        code: `
            const { z } = require('zod');
            exports.default = {
                type: 'function',
                description: 'Test',
                input: z.object({ value: z.number() }),
                output: z.object({ echoed: z.number() }),
                async exec(nango, trigger) { ${execBody} }
            };
        `,
        trigger: { kind: 'http', input: { value: 42 } },
        context: {
            accountId: 1,
            environmentName: 'dev',
            connection: { connectionId: 'connection-1', providerConfigKey: 'github', provider: 'github' }
        },
        internalAuthToken: 'task-token',
        echo: { scriptType: 'function', team: { id: 1, name: 'team' } }
    };
}

describe('runner-next', () => {
    const reports = new Map<string, PromiseWithResolvers<Report>>();
    const reportFor = (taskId: string) => {
        let report = reports.get(taskId);
        if (!report) {
            report = Promise.withResolvers<Report>();
            reports.set(taskId, report);
        }
        return report;
    };

    const fakeJobs = http.createServer((req, res) => {
        let raw = '';
        req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
        req.on('end', () => {
            reportFor(decodeURIComponent(req.url?.replace('/tasks/', '') ?? '')).resolve({
                method: req.method,
                authorization: req.headers.authorization,
                body: JSON.parse(raw) as PutTask['Body']
            });
            res.writeHead(204).end();
        });
    });
    let api: Server;
    let runnerUrl: string;

    const postTask = (body: unknown) =>
        fetch(`${runnerUrl}/tasks`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });

    beforeAll(async () => {
        fakeJobs.listen(0);
        api = server.listen(0);
        await Promise.all([once(fakeJobs, 'listening'), once(api, 'listening')]);
        jobs.url = urlOf(fakeJobs);
        runnerUrl = urlOf(api);
    });

    afterAll(async () => {
        await close(api);
        await close(fakeJobs);
    });

    it('executes a function and reports its output to jobs', async () => {
        const task = buildTask('task-success', `await nango.log('hello'); return { echoed: trigger.input.value };`);

        const res = await postTask(task);
        expect(res.status).toBe(202);
        expect(await res.json()).toEqual({ status: 'accepted' });

        const reported = await reportFor(task.taskId).promise;
        expect(reported).toMatchObject({
            method: 'PUT',
            authorization: 'Bearer task-token',
            body: {
                output: { echoed: 42 },
                functionRuntime: 'runner',
                telemetryBag: { customLogs: 1, proxyCalls: 0 }
            }
        });
        expect(reported.body.error).toBeUndefined();
    });

    it('reports a user error to jobs', async () => {
        const task = buildTask('task-user-error', `throw new Error('boom');`);

        const res = await postTask(task);
        expect(res.status).toBe(202);

        const reported = await reportFor(task.taskId).promise;
        expect(reported.body).toMatchObject({
            error: {
                type: 'script_internal_error',
                status: 500,
                payload: { name: 'Error', message: 'boom' }
            }
        });
        expect(reported.body.output).toBeUndefined();
    });

    it('rejects an invalid task without reporting to jobs', async () => {
        const { context: _context, ...task } = buildTask('task-invalid', `return { echoed: 1 };`);

        const res = await postTask(task);
        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ error: { code: 'invalid_request' } });
        expect(reports.has(task.taskId)).toBe(false);
    });

    it('rejects malformed JSON', async () => {
        const res = await fetch(`${runnerUrl}/tasks`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{'
        });
        expect(res.status).toBe(400);
        expect(await res.json()).toMatchObject({ error: { code: 'invalid_json' } });
    });
});
