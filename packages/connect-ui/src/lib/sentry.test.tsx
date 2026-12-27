import * as Sentry from '@sentry/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';

import { ErrorFallback } from '@/components/ErrorFallback';
import { APIError } from '@/lib/api';
import { I18nProvider } from '@/lib/i18n';
import { initSentry } from '@/lib/sentry';

import type { BrowserOptions, ErrorEvent } from '@sentry/react';

type Envelope = Parameters<ReturnType<NonNullable<BrowserOptions['transport']>>['send']>[0];

const TOKEN = 'SECRETTOKEN123';

let envelopes: Envelope[] = [];

function sentEvents(): ErrorEvent[] {
    return envelopes.flatMap(([, items]) => items.filter(([header]) => header.type === 'event').map(([, payload]) => payload as ErrorEvent));
}

async function showFallback(error: unknown): Promise<void> {
    await render(
        <I18nProvider defaultLanguage="en">
            <ErrorFallback error={error} />
        </I18nProvider>
    );
    await Sentry.flush(2000);
}

function expectNothingSecret(): void {
    const sent = JSON.stringify(envelopes);
    expect(sent).not.toContain(TOKEN);
    expect(sent).not.toContain('server text');
}

describe('Sentry reporting from the error screen', () => {
    const originalUrl = window.location.href;

    beforeAll(() => {
        initSentry({
            dsn: 'https://public@o0.ingest.sentry.io/0',
            environment: 'test',
            transport: () => ({
                send: (envelope) => {
                    envelopes.push(envelope);
                    return Promise.resolve({});
                },
                flush: () => Promise.resolve(true)
            })
        });
    });

    afterAll(async () => {
        await Sentry.close();
    });

    beforeEach(async () => {
        envelopes = [];
        Sentry.getCurrentScope().clearBreadcrumbs();
        window.history.replaceState(null, '', `?session_token=${TOKEN}#${TOKEN}`);
        await fetch(`/sentry-probe?session_token=${TOKEN}`);
        Sentry.addBreadcrumb({ category: 'console', message: `console line with ${TOKEN}` });
    });

    afterEach(() => {
        window.history.replaceState(null, '', originalUrl);
    });

    it('sends a crash with the token stripped from the page URL, breadcrumbs and message', async () => {
        await showFallback(new Error(`Render failed at https://customer.example.com/callback?session_token=${TOKEN}`));

        const [event] = sentEvents();
        expect(sentEvents()).toHaveLength(1);
        expect(event?.tags).toMatchObject({ failure: 'crash' });
        expect(event?.request?.url).not.toMatch(/[?#]/);
        expect(event?.exception?.values?.[0]?.value).toBe('Render failed at https://customer.example.com/callback');
        const [navigation, probe] = event?.breadcrumbs ?? [];
        expect(event?.breadcrumbs).toHaveLength(2);
        expect(navigation?.category).toBe('navigation');
        expect(navigation?.data?.['to']).not.toMatch(/[?#]/);
        expect(probe?.category).toBe('fetch');
        expect(probe?.data?.['url']).toBe('/sentry-probe');
        expect(event?.user).toEqual({ id: sessionStorage.getItem('nango_sentry_visit_id') });
        expect(event?.user?.id).toMatch(/^[0-9a-f]{32}$/);
        expect(event?.sdk?.settings).toEqual({ infer_ip: 'never' });
        expect(event?.extra).toBeUndefined();
        expectNothingSecret();
    });

    it('sends an API failure tagged with its status and code, without the server message', async () => {
        const res = new Response(null, { status: 400 });
        await showFallback(new APIError({ res, json: { error: { code: 'invalid_test_code', message: `server text ${TOKEN}` } } }));

        const [event] = sentEvents();
        expect(sentEvents()).toHaveLength(1);
        expect(event?.tags).toMatchObject({ failure: 'api', status: '400', code: 'invalid_test_code' });
        expect(event?.fingerprint).toEqual(['{{ default }}', '400', 'invalid_test_code']);
        expectNothingSecret();
    });

    it('sends a fetch that never got a response as a network failure', async () => {
        const error = await fetch(`http://127.0.0.1:9/?session_token=${TOKEN}`).catch((err: unknown) => err);
        await showFallback(error);

        expect(sentEvents()).toHaveLength(1);
        expect(sentEvents()[0]?.tags).toMatchObject({ failure: 'network' });
        expectNothingSecret();
    });

    it('sends the user agent, the referrer origin and the environment tags', async () => {
        await showFallback(new Error('boom'));

        const [event] = sentEvents();
        expect(event?.request?.headers?.['User-Agent']).toBe(navigator.userAgent);
        expect(event?.request?.headers?.['Referer']).not.toMatch(/[?#]|\/\/[^/]+\//);
        expect(event?.tags).toMatchObject({
            secure_context: String(window.isSecureContext),
            in_iframe: String(window.self !== window.top),
            language: navigator.language
        });
    });

    it('sends nothing for an expired session', async () => {
        await showFallback(new APIError({ res: new Response(null, { status: 401 }), json: undefined }));

        expect(envelopes).toEqual([]);
    });
});
