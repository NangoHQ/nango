import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { AuthError } from '@nangohq/frontend';

import { triggerClose } from '@/lib/events';
import { useNango } from '@/lib/nango';
import { expectAccessibleInBothThemes } from '@/test/a11y';
import { expectFocusRingsContrast, expectIconContrast, inBothThemes } from '@/test/contrast';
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
import type { ConnectSessionOutput, SimplifiedJSONSchema } from '@nangohq/types';
import type { MockInstance } from 'vitest';

vi.mock('@/lib/nango', () => ({ useNango: vi.fn() }));

// Spy `triggerClose` so the Close test can assert activation directly (it posts to the parent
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
    await expect.element(page.getByRole('heading', { name: 'Connect GitHub' })).toBeInTheDocument();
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
            await expect.element(page.getByRole('heading', { name: 'Connect GitHub' })).toBeInTheDocument();

            await expectAccessibleInBothThemes(container);
        });

        it('is operable by keyboard (type credentials + submit with Enter)', async () => {
            await renderApp({ route: '/go', seedStore });
            await expect.element(page.getByRole('heading', { name: 'Connect GitHub' })).toBeInTheDocument();

            const apiKey = page.getByPlaceholder('Your API Key');
            apiKey.element().focus();
            await expect.element(apiKey).toHaveFocus();
            await userEvent.keyboard('secret-key{Enter}');

            await vi.waitFor(() => {
                expect(auth).toHaveBeenCalled();
            });
        });

        it('meets 3:1 non-text contrast for focus rings in light and dark mode', async () => {
            const { container } = await renderApp({ route: '/go', seedStore });
            await expect.element(page.getByRole('heading', { name: 'Connect GitHub' })).toBeInTheDocument();

            await inBothThemes(async (theme) => {
                await expectFocusRingsContrast(container, theme);
            });
        });

        it('keeps Connect enabled in the dashboard preview without connecting', async () => {
            await renderApp({ route: '/go', seedStore: { ...seedStore, isPreview: true } });
            const connect = page.getByRole('button', { name: 'Connect', exact: true });
            await expect.element(connect).toBeEnabled();

            await userEvent.click(connect);
            expect(auth).not.toHaveBeenCalled();
        });

        it('reveals a secret value on request', async () => {
            await renderApp({ route: '/go', seedStore });
            const apiKey = page.getByPlaceholder('Your API Key');
            await expect.element(apiKey).toHaveAttribute('type', 'password');

            await userEvent.click(page.getByRole('button', { name: 'Show value' }));

            await expect.element(apiKey).toHaveAttribute('type', 'text');
        });

        it('warns when the browser blocks the pop-up and offers to try again', async () => {
            auth.mockRejectedValue(new AuthError('blocked', 'blocked_by_browser'));
            const { container } = await renderApp({ route: '/go', seedStore });
            await submitCredentials();

            await expect.element(page.getByRole('alert')).toHaveTextContent('Your browser blocked the pop-up');
            await expect.element(page.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
            await expectAccessibleInBothThemes(container);
        });

        it('explains that nothing was connected when the pop-up is closed early', async () => {
            auth.mockRejectedValue(new AuthError('closed', 'window_closed'));
            const { container } = await renderApp({ route: '/go', seedStore });
            await submitCredentials();

            await expect.element(page.getByText("The pop-up was closed. Sign-in to GitHub wasn't finished, so nothing was connected.")).toBeInTheDocument();
            await expectAccessibleInBothThemes(container);
        });
    });

    describe('OAuth pop-up', () => {
        const oauthSeed = {
            provider: {
                auth_mode: 'OAUTH2' as const,
                display_name: 'Salesforce',
                name: 'salesforce',
                docs: 'https://docs.example.com/salesforce',
                logo_url: 'https://app.nango.dev/images/template-logos/salesforce.svg'
            },
            integration: { ...integrationFixture, unique_key: 'salesforce', provider: 'salesforce', display_name: 'Salesforce' }
        };

        it('says what it is waiting for while the pop-up is open', async () => {
            auth.mockReturnValue(new Promise(() => {}));
            await renderApp({ route: '/go', seedStore: oauthSeed });

            await userEvent.click(page.getByRole('button', { name: 'Connect to Salesforce' }));

            await expect.element(page.getByRole('button', { name: 'Waiting for Salesforce…' })).toBeDisabled();
            await expect.element(page.getByRole('button', { name: 'Reopen pop-up' })).toBeInTheDocument();
        });

        it('offers to try again when Reopen finds the pop-up already closed', async () => {
            auth.mockReturnValue(new Promise(() => {}));
            vi.mocked(useNango).mockReturnValue({ auth, create, clear, win: { modal: { closed: true } } } as unknown as Nango);
            await renderApp({ route: '/go', seedStore: oauthSeed });

            await userEvent.click(page.getByRole('button', { name: 'Connect to Salesforce' }));
            clear.mockClear();
            await userEvent.click(page.getByRole('button', { name: 'Reopen pop-up' }));

            await expect.element(page.getByRole('button', { name: 'Try again' })).toBeEnabled();
            expect(clear).toHaveBeenCalledOnce();
        });

        it('keeps the pop-up wording when the only field is pre-filled by the session', async () => {
            await renderApp({
                route: '/go',
                seedStore: {
                    ...oauthSeed,
                    provider: {
                        ...oauthSeed.provider,
                        connection_config: { subdomain: { type: 'string', title: 'Subdomain', description: 'Subdomain', order: 1, automated: false } }
                    },
                    session: { integrations_config_defaults: { salesforce: { connection_config: { subdomain: 'acme' } } } } as unknown as ConnectSessionOutput
                }
            });

            await expect.element(page.getByRole('button', { name: 'Connect to Salesforce' })).toBeInTheDocument();
            await expect.element(page.getByText(/A pop-up will open/)).toBeInTheDocument();
            await expect.element(page.getByLabelText('Subdomain')).toHaveValue('acme');
        });
    });

    describe('select field', () => {
        it('picking an option keeps Connect UI open', async () => {
            await renderApp({
                route: '/go',
                seedStore: {
                    ...seedStore,
                    provider: {
                        ...apiKeyProvider,
                        connection_config: {
                            region: { type: 'string', title: 'Region', description: 'Region', order: 1, automated: false, enum: ['us', 'eu'] }
                        }
                    }
                }
            });

            await userEvent.click(page.getByRole('combobox', { name: 'Region' }));
            await userEvent.click(page.getByRole('option', { name: 'eu' }));

            await expect.element(page.getByRole('combobox', { name: 'Region' })).toHaveTextContent('eu');
            expect(triggerClose).not.toHaveBeenCalled();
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
            await expect.element(page.getByRole('heading', { name: 'GitHub connected' })).toBeInTheDocument();
            return container;
        }

        it('has no accessibility violations in light or dark mode', async () => {
            await expectAccessibleInBothThemes(await renderSuccess());
        });

        it('centers its content in a link opened in its own tab, which has no Close button', async () => {
            await renderApp({ route: '/go', seedStore: { ...seedStore, isAuthLink: true } });
            await submitCredentials();
            const heading = page.getByRole('heading', { name: 'GitHub connected' });
            await expect.element(heading).toBeInTheDocument();

            expect(page.getByRole('button', { name: 'Close' }).query()).toBeNull();
            const group = heading.element().parentElement?.parentElement;
            const area = heading.element().closest('.overflow-y-auto');
            if (!group || !area) {
                throw new Error('Success screen has no tile-and-title group or scroll area');
            }
            const content = group.getBoundingClientRect();
            const box = area.getBoundingClientRect();
            expect(Math.abs(content.top + content.height / 2 - (box.top + box.height / 2))).toBeLessThan(2);
        });

        it('meets 3:1 non-text contrast for focus rings in light and dark mode', async () => {
            const container = await renderSuccess();
            await inBothThemes((theme) => expectFocusRingsContrast(container, theme));
        });

        it('Close button is keyboard operable', async () => {
            await renderSuccess();

            const close = page.getByRole('button', { name: 'Close' }).last();
            close.element().focus();
            await expect.element(close).toHaveFocus();
            await userEvent.keyboard('{Enter}');

            await vi.waitFor(() => expect(triggerClose).toHaveBeenCalledWith('click:finish'));
        });
    });

    describe('error screen', () => {
        async function renderError(): Promise<HTMLElement> {
            auth.mockRejectedValue(new AuthError('Invalid credentials', 'connection_test_failed'));
            const { container } = await renderApp({ route: '/go', seedStore });
            await submitCredentials();
            await expect.element(page.getByRole('heading', { name: "Couldn't connect GitHub" })).toBeInTheDocument();
            return container;
        }

        it('has no accessibility violations in light or dark mode', async () => {
            await expectAccessibleInBothThemes(await renderError());
        });

        it('has no accessibility violations with the error details open', async () => {
            const container = await renderError();
            await userEvent.click(page.getByRole('button', { name: 'Show error details' }));
            await expect.element(page.getByRole('button', { name: 'Copy error details' })).toBeInTheDocument();

            await expectAccessibleInBothThemes(container);
            await inBothThemes(async (theme) => {
                await expectFocusRingsContrast(container, theme);
                expectIconContrast([...container.querySelectorAll('svg.lucide-x, svg.lucide-copy')], `${theme} icons`);
            });
        });

        it('Try again returns to the credentials form', async () => {
            await renderError();

            await userEvent.click(page.getByRole('button', { name: 'Try again' }));

            await expect.element(page.getByRole('heading', { name: 'Connect GitHub' })).toBeInTheDocument();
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
            await expect.element(page.getByRole('heading', { name: 'Connect GitHub' })).toBeInTheDocument();
        });

        it('says the credentials were rejected', async () => {
            await renderError();

            await expect.element(page.getByText("GitHub didn't accept these credentials. Check them and try again.")).toBeInTheDocument();
        });

        it('offers Close instead of Try again when the connection limit is reached', async () => {
            auth.mockRejectedValue(new AuthError('Resource capped', 'resource_capped'));
            await renderApp({ route: '/go', seedStore });
            await submitCredentials();

            await expect.element(page.getByText("This app has reached its connection limit. Contact the app's support team.")).toBeInTheDocument();
            expect(page.getByRole('button', { name: 'Try again' }).query()).toBeNull();
            await userEvent.click(page.getByText('Close', { exact: true }));
            await vi.waitFor(() => expect(triggerClose).toHaveBeenCalledWith('click:close'));
        });

        it('offers no button when the connection limit is reached in a link opened in its own tab', async () => {
            auth.mockRejectedValue(new AuthError('Resource capped', 'resource_capped'));
            await renderApp({ route: '/go', seedStore: { ...seedStore, isAuthLink: true } });
            await submitCredentials();

            await expect.element(page.getByText("This app has reached its connection limit. Contact the app's support team.")).toBeInTheDocument();
            expect(page.getByRole('button', { name: 'Close' }).query()).toBeNull();
            expect(page.getByRole('button', { name: 'Try again' }).query()).toBeNull();
        });

        it('keeps the generic description for an unknown error', async () => {
            auth.mockRejectedValue(new Error('Request failed with status code 504'));
            await renderApp({ route: '/go', seedStore });
            await submitCredentials();

            await expect.element(page.getByText('Something went wrong while connecting to GitHub. Try again, or check the error details.')).toBeInTheDocument();
        });
    });

    describe('preconfigured credentials (integration_config)', () => {
        it('hides a credential field already set at the integration level, but still asks for the rest', async () => {
            await renderApp({ route: '/go', seedStore: { provider: twoStepProvider, integration: twoStepIntegrationFixture } });
            await expect.element(page.getByRole('heading', { name: 'Connect Sage Intacct' })).toBeInTheDocument();

            await expect.element(page.getByPlaceholder('Username')).toBeInTheDocument();
            expect(page.getByPlaceholder('Client ID').query()).toBeNull();
        });

        it('asks for the field when nothing is preconfigured at the integration level', async () => {
            await renderApp({ route: '/go', seedStore: { provider: twoStepProvider, integration: twoStepIntegrationFixtureNoPreconfig } });
            await expect.element(page.getByRole('heading', { name: 'Connect Sage Intacct' })).toBeInTheDocument();

            await expect.element(page.getByPlaceholder('Client ID')).toBeInTheDocument();
            await expect.element(page.getByPlaceholder('Username')).toBeInTheDocument();
        });
    });
    describe('preconfigured connection_config', () => {
        it('does not show a connection_config field already set at the integration level', async () => {
            await renderApp({ route: '/go', seedStore: { provider: dualConfigProvider, integration: dualConfigIntegrationFixture } });
            await expect.element(page.getByRole('heading', { name: 'Connect Stripe App (Sandbox)' })).toBeInTheDocument();

            expect(page.getByPlaceholder('App Domain').query()).toBeNull();
        });

        it('asks for the field when nothing is preconfigured at the integration level', async () => {
            await renderApp({ route: '/go', seedStore: { provider: dualConfigProvider, integration: dualConfigIntegrationFixtureNoPreconfig } });
            await expect.element(page.getByRole('heading', { name: 'Connect Stripe App (Sandbox)' })).toBeInTheDocument();

            await expect.element(page.getByPlaceholder('App Domain')).toBeInTheDocument();
        });
    });

    describe('cross-provider TWO_STEP schema isolation', () => {
        it('renders Sage Intacct with its own clientId fallback field', async () => {
            await renderApp({ route: '/go', seedStore: { provider: twoStepProvider, integration: twoStepIntegrationFixtureNoPreconfig } });
            await expect.element(page.getByRole('heading', { name: 'Connect Sage Intacct' })).toBeInTheDocument();
            await expect.element(page.getByPlaceholder('Client ID')).toBeInTheDocument();
        });

        it('does not leak that fallback field into a later, unrelated TWO_STEP provider', async () => {
            await renderApp({ route: '/go', seedStore: { provider: twoStepOtherProvider, integration: twoStepOtherIntegrationFixture } });
            await expect.element(page.getByRole('heading', { name: 'Connect Tableau' })).toBeInTheDocument();
            await expect.element(page.getByPlaceholder('Personal App Token', { exact: true })).toBeInTheDocument();
            expect(page.getByPlaceholder('Client ID').query()).toBeNull();
        });
    });
});
