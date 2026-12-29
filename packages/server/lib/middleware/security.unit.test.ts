import { afterEach, describe, expect, it, vi } from 'vitest';

import type * as NangoUtils from '@nangohq/utils';
import type { NextFunction, Request, Response } from 'express';

function runMiddlewares(middlewares: ((req: Request, res: Response, next: NextFunction) => void)[]): Record<string, string> {
    const headers: Record<string, string> = {};
    const req = {} as Request;
    const res = {
        setHeader: (name: string, value: string | number | readonly string[]) => {
            headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
        },
        removeHeader: (name: string) => {
            delete headers[name.toLowerCase()];
        }
    } as unknown as Response;

    for (const mw of middlewares) {
        mw(req, res, () => undefined);
    }

    return headers;
}

describe('securityMiddlewares', () => {
    afterEach(() => {
        vi.resetModules();
        vi.doUnmock('@nangohq/utils');
        delete process.env['CSP_REPORT_ONLY'];
    });

    it('omits upgrade-insecure-requests and HSTS when serving over plain HTTP', async () => {
        process.env['CSP_REPORT_ONLY'] = 'false';
        vi.doMock('@nangohq/utils', async (importOriginal) => {
            const actual = await importOriginal<typeof NangoUtils>();
            return {
                ...actual,
                basePublicUrl: 'http://192.168.1.10:3003',
                baseUrl: 'http://192.168.1.10:3003',
                connectUrl: 'http://192.168.1.10:3009',
                connectUrlAsDocumentBase: () => new URL('http://192.168.1.10:3009/'),
                dashboardApiUrl: '/'
            };
        });

        const { securityMiddlewares } = await import('./security.js');
        const headers = runMiddlewares(securityMiddlewares());

        expect(headers['content-security-policy']).toBeDefined();
        expect(headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
        expect(headers['strict-transport-security']).toBeUndefined();
    });

    it('includes upgrade-insecure-requests and HSTS when serving over HTTPS', async () => {
        process.env['CSP_REPORT_ONLY'] = 'false';
        vi.doMock('@nangohq/utils', async (importOriginal) => {
            const actual = await importOriginal<typeof NangoUtils>();
            return {
                ...actual,
                basePublicUrl: 'https://app.nango.dev',
                baseUrl: 'https://api.nango.dev',
                connectUrl: 'https://connect.nango.dev',
                connectUrlAsDocumentBase: () => new URL('https://connect.nango.dev/'),
                dashboardApiUrl: '/'
            };
        });

        const { securityMiddlewares } = await import('./security.js');
        const headers = runMiddlewares(securityMiddlewares());

        expect(headers['content-security-policy']).toContain('upgrade-insecure-requests');
        expect(headers['strict-transport-security']).toBeDefined();
    });

    it('omits upgrade-insecure-requests and HSTS when dashboard is HTTP even if API is HTTPS', async () => {
        process.env['CSP_REPORT_ONLY'] = 'false';
        vi.doMock('@nangohq/utils', async (importOriginal) => {
            const actual = await importOriginal<typeof NangoUtils>();
            return {
                ...actual,
                basePublicUrl: 'http://192.168.1.10:3003',
                baseUrl: 'https://api.example.com',
                connectUrl: 'http://192.168.1.10:3009',
                connectUrlAsDocumentBase: () => new URL('http://192.168.1.10:3009/'),
                dashboardApiUrl: '/'
            };
        });

        const { securityMiddlewares } = await import('./security.js');
        const headers = runMiddlewares(securityMiddlewares());

        expect(headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
        expect(headers['strict-transport-security']).toBeUndefined();
    });
});
