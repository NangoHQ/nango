import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { AuthError } from '@nangohq/frontend';

import { triggerClose } from '@/lib/events';
import { useNango } from '@/lib/nango';
import { expectAccessibleInBothThemes } from '@/test/a11y';
import {
    apiKeyProvider,
    authResultFixture,
    dualConfigIntegrationFixture,
    dualConfigIntegrationFixtureNoPreconfig,
    dualConfigProvider,
    integrationFixture,
    twoStepIntegrationFixture,
    twoStepIntegrationFixtureNoPreconfig,
    twoStepOtherIntegrationFixture,
    twoStepOtherProvider,
    twoStepProvider
} from '@/test/fixtures';
import { renderApp } from '@/test/render';

import type * as EventsModule from '@/lib/events';
import type Nango from '@nangohq/frontend';
import type { SimplifiedJSONSchema } from '@nangohq/types';
import type { MockInstance } from 'vitest';

vi.mock('@/lib/nango', () => ({ useNango: vi.fn() }));

// Spy `triggerClose` so the Finish test can assert activation directly (it posts to the parent
// frame, which isn't observable from inside Vitest's test iframe). Other exports stay real.
vi.mock('@/lib/events', async (importActual) => {
    const actual = await importActual<typeof EventsModule>();
    return { ...actual, triggerClose: vi.fn() };
});

const auth = vi.fn();
const create = vi.fn();
const clear = vi.fn();

// API_KEY provider + integration are read from the store by Go to build the credentials form.
const seedStore = { provider: apiKeyProvider, integration: integrationFixture };

/** Fill the single API key field and submit, driving Go into its success or error state. */
async function submitCredentials(): Promise<void> {
    await expect.element(page.getByRole('heading', { name: 'Link GitHub Account' })).toBeInTheDocument();
    await userEvent.type(page.getByPlaceholder('Your API Key'), 'secret-key');
    await userEvent.click(page.getByRole('button', { name: 'Connect' }));
}

describe('Go', () => {
    beforeEach(() => {
        auth.mockResolvedValue(authResultFixture);
        create.mockResolvedValue(authResultFixture);
        // The Nango fake only needs the methods Go calls; cast away the rest of the SDK surface.
        vi.mocked(useNango).mockReturnValue({ auth, create, clear } as unknown as Nango);
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    describe('credentials form', () => {
        it('has no accessibility violations in light or dark mode', async () => {
            const { container } = await renderApp({ route: '/go', seedStore });
            await expect.element(page.getByRole('heading', { name: 'Link GitHub Account' })).toBeInTheDocument();

            await expectAccessibleInBothThemes(container);
        });

        it('is operable by keyboard (type credentials + submit with Enter)', async () => {
            await renderApp({ route: '/go', seedStore });
            await expect.element(page.getByRole('heading', { name: 'Link GitHub Account' })).toBeInTheDocument();

            const apiKey = page.getByPlaceholder('Your API Key');
            apiKey.element().focus();
            await expect.element(apiKey).toHaveFocus();
            await userEvent.keyboard('secret-key{Enter}');

            await vi.waitFor(() => {
                expect(auth).toHaveBeenCalled();
            });
        });
    });

    describe('invalid field telemetry', () => {
        const patternProvider = {
            ...apiKeyProvider,
            credentials: {
                apiKey: {
                    type: 'string',
                    title: 'API Key',
                    description: 'API Key',
                    example: 'Your API Key',
                    pattern: '^EA[A-Za-z0-9]+$',
                    automated: false,
                    order: 1
                }
            }
        } satisfies typeof apiKeyProvider & { credentials: Record<string, SimplifiedJSONSchema> };

        // The real telemetry() runs, so capture the beacon it sends instead of mocking the module: a module mock
        // here leaks into other files when the browser runner executes them in parallel.
        let sendBeacon: MockInstance<Navigator['sendBeacon']>;
        beforeEach(() => {
            sendBeacon = vi.spyOn(navigator, 'sendBeacon').mockReturnValue(true);
        });
        afterEach(() => {
            sendBeacon.mockRestore();
        });

        const seedStore = { provider: patternProvider, integration: integrationFixture, sessionToken: 'session-token' };

        async function invalidFieldEvents(): Promise<{ event: string; dimensions?: Record<string, unknown>; [key: string]: unknown }[]> {
            const bodies = await Promise.all(sendBeacon.mock.calls.map(([, body]) => (body as Blob).text()));
            return bodies.map((body) => JSON.parse(body) as { event: string }).filter((body) => body.event === 'view:invalid_field');
        }

        it('reports a field the user leaves with a value that fails its pattern, once, with no value', async () => {
            await renderApp({ route: '/go', seedStore });
            const apiKey = page.getByPlaceholder('Your API Key');

            await userEvent.type(apiKey, 'XYZ-not-a-token');
            expect(await invalidFieldEvents()).toHaveLength(0);

            await userEvent.tab();
            await vi.waitFor(async () => expect(await invalidFieldEvents()).toHaveLength(1));
            const [event] = await invalidFieldEvents();
            expect(event?.dimensions).toEqual({ integration: 'github', field: 'credentials.apiKey' });
            expect(JSON.stringify(event)).not.toContain('XYZ-not-a-token');

            await userEvent.click(apiKey);
            await userEvent.tab();
            expect(await invalidFieldEvents()).toHaveLength(1);
        });

        it('does not report an empty field or a valid value', async () => {
            await renderApp({ route: '/go', seedStore });
            const apiKey = page.getByPlaceholder('Your API Key');

            await userEvent.type(apiKey, 'x');
            await userEvent.clear(apiKey);
            await userEvent.tab();

            await userEvent.type(apiKey, 'EAJO123abc');
            await userEvent.tab();

            expect(await invalidFieldEvents()).toHaveLength(0);
        });

        it('does not report an emptied format field, which has no required check before its format', async () => {
            const hostnameProvider = {
                ...patternProvider,
                credentials: {
                    ...patternProvider.credentials,
                    host: {
                        type: 'string',
                        title: 'Host',
                        description: 'Host',
                        example: 'Your Host',
                        format: 'hostname',
                        automated: false,
                        order: 2
                    }
                }
            } satisfies typeof apiKeyProvider & { credentials: Record<string, SimplifiedJSONSchema> };
            await renderApp({ route: '/go', seedStore: { ...seedStore, provider: hostnameProvider } });
            const host = page.getByPlaceholder('Your Host');

            await userEvent.type(host, 'x');
            await userEvent.clear(host);
            await userEvent.tab();

            expect(await invalidFieldEvents()).toHaveLength(0);

            await userEvent.type(host, 'not a host!');
            await userEvent.tab();
            await vi.waitFor(async () => expect(await invalidFieldEvents()).toHaveLength(1));
            expect((await invalidFieldEvents())[0]?.dimensions).toEqual({ integration: 'github', field: 'credentials.host' });
        });
    });

    describe('success screen', () => {
        async function renderSuccess(): Promise<HTMLElement> {
            const { container } = await renderApp({ route: '/go', seedStore });
            await submitCredentials();
            await expect.element(page.getByRole('heading', { name: 'Success!' })).toBeInTheDocument();
            return container;
        }

        // Skipped pending NAN-6055: the primary button (.bg-primary) fails WCAG AA contrast
        // (white #ffffff on brand #00b2e3 ≈ 2.5:1, needs 4.5:1). It's a design-system token fix;
        // re-enable once https://linear.app/nango/issue/NAN-6055 lands.
        it.skip('has no accessibility violations in light or dark mode', async () => {
            await expectAccessibleInBothThemes(await renderSuccess());
        });

        it('Finish button is keyboard operable', async () => {
            await renderSuccess();

            const finish = page.getByRole('button', { name: 'Finish' });
            finish.element().focus();
            await expect.element(finish).toHaveFocus();
            await userEvent.keyboard('{Enter}');

            // Enter must actually activate Finish, which closes the dialog.
            await vi.waitFor(() => expect(triggerClose).toHaveBeenCalledWith('click:finish'));
        });
    });

    describe('error screen', () => {
        async function renderError(): Promise<HTMLElement> {
            auth.mockRejectedValue(new AuthError('Invalid credentials', 'connection_test_failed'));
            const { container } = await renderApp({ route: '/go', seedStore });
            await submitCredentials();
            await expect.element(page.getByRole('heading', { name: 'Connection failed' })).toBeInTheDocument();
            return container;
        }

        // Skipped pending NAN-6055: the primary button (.bg-primary) fails WCAG AA contrast
        // (white #ffffff on brand #00b2e3 ≈ 2.5:1, needs 4.5:1). It's a design-system token fix;
        // re-enable once https://linear.app/nango/issue/NAN-6055 lands.
        it.skip('has no accessibility violations in light or dark mode', async () => {
            await expectAccessibleInBothThemes(await renderError());
        });

        it('error-details toggle and Back button are keyboard operable', async () => {
            await renderError();

            const toggle = page.getByRole('button', { name: 'Show error details' });
            toggle.element().focus();
            await userEvent.keyboard('{Enter}');
            await expect.element(page.getByRole('button', { name: 'Hide error details' })).toBeInTheDocument();

            const back = page.getByRole('button', { name: 'Back' });
            back.element().focus();
            await expect.element(back).toHaveFocus();
            await userEvent.keyboard('{Enter}');

            // Back returns to the credentials form.
            await expect.element(page.getByRole('heading', { name: 'Link GitHub Account' })).toBeInTheDocument();
        });
    });

    describe('preconfigured credentials (integration_config)', () => {
        it('hides a credential field already set at the integration level, but still asks for the rest', async () => {
            await renderApp({ route: '/go', seedStore: { provider: twoStepProvider, integration: twoStepIntegrationFixture } });
            await expect.element(page.getByRole('heading', { name: 'Link Sage Intacct Account' })).toBeInTheDocument();

            await expect.element(page.getByPlaceholder('Username')).toBeInTheDocument();
            expect(page.getByPlaceholder('Client ID').query()).toBeNull();
        });

        it('asks for the field when nothing is preconfigured at the integration level', async () => {
            await renderApp({ route: '/go', seedStore: { provider: twoStepProvider, integration: twoStepIntegrationFixtureNoPreconfig } });
            await expect.element(page.getByRole('heading', { name: 'Link Sage Intacct Account' })).toBeInTheDocument();

            await expect.element(page.getByPlaceholder('Client ID')).toBeInTheDocument();
            await expect.element(page.getByPlaceholder('Username')).toBeInTheDocument();
        });
    });
    describe('preconfigured connection_config', () => {
        it('does not show a connection_config field already set at the integration level', async () => {
            await renderApp({ route: '/go', seedStore: { provider: dualConfigProvider, integration: dualConfigIntegrationFixture } });
            await expect.element(page.getByRole('heading', { name: 'Link Stripe App (Sandbox) Account' })).toBeInTheDocument();

            expect(page.getByPlaceholder('App Domain').query()).toBeNull();
        });

        it('asks for the field when nothing is preconfigured at the integration level', async () => {
            await renderApp({ route: '/go', seedStore: { provider: dualConfigProvider, integration: dualConfigIntegrationFixtureNoPreconfig } });
            await expect.element(page.getByRole('heading', { name: 'Link Stripe App (Sandbox) Account' })).toBeInTheDocument();

            await expect.element(page.getByPlaceholder('App Domain')).toBeInTheDocument();
        });
    });

    describe('cross-provider TWO_STEP schema isolation', () => {
        it('renders Sage Intacct with its own clientId fallback field', async () => {
            await renderApp({ route: '/go', seedStore: { provider: twoStepProvider, integration: twoStepIntegrationFixtureNoPreconfig } });
            await expect.element(page.getByRole('heading', { name: 'Link Sage Intacct Account' })).toBeInTheDocument();
            await expect.element(page.getByPlaceholder('Client ID')).toBeInTheDocument();
        });

        it('does not leak that fallback field into a later, unrelated TWO_STEP provider', async () => {
            await renderApp({ route: '/go', seedStore: { provider: twoStepOtherProvider, integration: twoStepOtherIntegrationFixture } });
            await expect.element(page.getByRole('heading', { name: 'Link Tableau Account' })).toBeInTheDocument();
            await expect.element(page.getByPlaceholder('Personal App Token', { exact: true })).toBeInTheDocument();
            expect(page.getByPlaceholder('Client ID').query()).toBeNull();
        });
    });
});
