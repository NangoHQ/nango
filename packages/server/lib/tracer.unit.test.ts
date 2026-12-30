import tracer from 'dd-trace';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

interface ExportedSpan {
    name: string;
    meta: Record<string, string>;
}

const realIp = '203.0.113.10';
const forgedIp = '198.51.100.73';

describe('tracer', () => {
    const spans: ExportedSpan[] = [];
    let server: Server;

    beforeAll(async () => {
        await import('./tracer.js');

        const { _tracer } = tracer as unknown as { _tracer: { _exporter: { export: (trace: ExportedSpan[]) => void } } };
        vi.spyOn(_tracer._exporter, 'export').mockImplementation((trace) => {
            spans.push(...trace);
        });

        const { default: express } = await import('express');
        const app = express();
        app.set('trust proxy', 1);
        app.get('/:id', (_req, res) => {
            res.end();
        });
        await new Promise<void>((resolve) => {
            server = app.listen(0, '127.0.0.1', () => {
                resolve();
            });
        });
    });

    afterAll(() => {
        server.close();
    });

    it.each([
        { id: 'direct', forwardedFor: realIp },
        { id: 'forged', forwardedFor: `${forgedIp}, ${realIp}` },
        { id: 'private-then-forged', forwardedFor: `10.0.0.1, ${forgedIp}, ${realIp}` }
    ])('should record the client IP added by the load balancer ($id)', async ({ id, forwardedFor }) => {
        const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/${id}`;
        await fetch(url, { headers: { 'x-forwarded-for': forwardedFor } });

        const span = await vi.waitFor(() => {
            const found = spans.find((s) => s.name === 'express.request' && s.meta['http.url'] === url);
            expect(found).toBeDefined();
            return found;
        });

        expect(span?.meta['http.client_ip']).toBe(realIp);
        expect(span?.meta['http.request.headers.x-forwarded-for']).toBe(forwardedFor);
    });
});
