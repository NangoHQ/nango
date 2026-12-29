import Orb from 'orb-billing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OrbClient } from './client.js';

/**
 * The Orb SDK is stubbed, so these pin the query we send and which invoices we count —
 * neither of which the endpoint's integration tests can see, since they mock the client itself.
 */
function clientWith(invoices: { due_date: string | null; amount_due: string }[]) {
    const client = new OrbClient();
    // `for await` accepts a sync iterable, so the array stands in for Orb's paginated response.
    const list = vi.fn().mockReturnValue(invoices);
    (client as unknown as { orbSDK: { invoices: { list: typeof list } } }).orbSDK = { invoices: { list } };
    return { client, list };
}

describe('OrbClient.getOverdueInvoices', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-07-14T15:00:00Z'));
    });

    it('asks Orb only for outstanding invoices due yesterday or earlier', async () => {
        const { client, list } = clientWith([]);

        await client.getOverdueInvoices(42);

        expect(list).toHaveBeenCalledWith({
            external_customer_id: '42',
            status: ['issued', 'synced'],
            date_type: 'due_date',
            // A date, not a timestamp — Orb documents this filter as `format: date`.
            'due_date[lt]': '2026-07-13'
        });
    });

    it('reports overdue when an invoice still owes money', async () => {
        const { client } = clientWith([{ due_date: '2026-07-01T00:00:00Z', amount_due: '42.00' }]);

        expect((await client.getOverdueInvoices(42)).unwrap()).toStrictEqual({ hasOverdue: true });
    });

    it('ignores fully-credited invoices, which Orb still reports as issued', async () => {
        const { client } = clientWith([{ due_date: '2026-07-01T00:00:00Z', amount_due: '0.00' }]);

        expect((await client.getOverdueInvoices(42)).unwrap()).toStrictEqual({ hasOverdue: false });
    });

    it('keeps paging past a credited invoice to find a still-owed one', async () => {
        const { client } = clientWith([
            { due_date: '2026-07-01T00:00:00Z', amount_due: '0.00' },
            { due_date: '2026-07-02T00:00:00Z', amount_due: '10.00' }
        ]);

        expect((await client.getOverdueInvoices(42)).unwrap()).toStrictEqual({ hasOverdue: true });
    });

    it('reports nothing overdue for an empty result', async () => {
        const { client } = clientWith([]);

        expect((await client.getOverdueInvoices(42)).unwrap()).toStrictEqual({ hasOverdue: false });
    });
});

/** Stubs `invoices.fetchUpcoming` so the error mapping can be exercised without Orb. */
function clientRejecting(err: unknown) {
    const client = new OrbClient();
    const fetchUpcoming = vi.fn().mockRejectedValue(err);
    (client as unknown as { orbSDK: { invoices: { fetchUpcoming: typeof fetchUpcoming } } }).orbSDK = { invoices: { fetchUpcoming } };
    return client;
}

describe('OrbClient.getUpcomingInvoice', () => {
    it('reports an ended subscription as no figure rather than a failure', async () => {
        // Orb answers with a 400, not a 404, and a plan row keeps its subscription id after the
        // subscription ends — so this is reachable from ordinary data, not a corrupted state.
        const err = new Orb.BadRequestError(
            400,
            {
                status: 400,
                title: 'Request validation did not succeed.',
                validation_errors: ['Unable to view upcoming invoice for subscription with status ended.']
            },
            'Request validation did not succeed.',
            {}
        );

        expect((await clientRejecting(err).getUpcomingInvoice('sub_ended')).unwrap()).toBeNull();
    });

    it('still errors on a bad request that is not an ended subscription', async () => {
        const err = new Orb.BadRequestError(400, { status: 400, validation_errors: ['subscription_id is not a valid id'] }, 'bad', {});

        expect((await clientRejecting(err).getUpcomingInvoice('nope')).isErr()).toBe(true);
    });

    it('reports a missing subscription as no figure', async () => {
        const err = new Orb.NotFoundError(404, { status: 404 }, 'not found', {});

        expect((await clientRejecting(err).getUpcomingInvoice('sub_gone')).unwrap()).toBeNull();
    });
});

function clientWithCosts(fetchCosts: ReturnType<typeof vi.fn>) {
    const client = new OrbClient();
    (client as unknown as { orbSDK: { subscriptions: { fetchCosts: typeof fetchCosts } } }).orbSDK = { subscriptions: { fetchCosts } };
    return client;
}

describe('OrbClient.getPeriodCosts', () => {
    it('asks for the cumulative view of the current period, cached', () => {
        const fetchCosts = vi.fn().mockResolvedValue({ data: [] });

        void clientWithCosts(fetchCosts).getPeriodCosts('sub_1');

        expect(fetchCosts).toHaveBeenCalledWith(
            'sub_1',
            { view_mode: 'cumulative' },
            { headers: { 'Orb-Cache-Control': 'cache', 'Orb-Cache-Max-Age-Seconds': '300' } }
        );
    });

    it('reports a missing subscription as no figure', async () => {
        const fetchCosts = vi.fn().mockRejectedValue(new Orb.NotFoundError(404, { status: 404 }, 'not found', {}));

        expect((await clientWithCosts(fetchCosts).getPeriodCosts('sub_gone')).unwrap()).toBeNull();
    });

    it('errors on anything else, rather than reading as no charges', async () => {
        const fetchCosts = vi.fn().mockRejectedValue(new Orb.BadRequestError(400, { status: 400 }, 'bad', {}));

        expect((await clientWithCosts(fetchCosts).getPeriodCosts('sub_1')).isErr()).toBe(true);
    });

    it('scopes an unparseable amount to its own metric, not the whole page — no other price to fall back on here', async () => {
        const fetchCosts = vi.fn().mockResolvedValue({
            data: [
                {
                    timeframe_end: '2026-09-01T00:00:00+00:00',
                    per_price_costs: [
                        {
                            price_id: 'price_1',
                            subtotal: 'n/a',
                            price: { price_type: 'usage_price', currency: 'USD', name: 'Sync records', billable_metric: { id: 'AinLoHESvrXqhEig' } }
                        }
                    ]
                }
            ]
        });

        // Only one price in the whole bucket, and it's the malformed one, so nothing is left to state
        // a currency in — null here, not a 500.
        expect((await clientWithCosts(fetchCosts).getPeriodCosts('sub_1')).unwrap()).toBeNull();
    });

    it('keeps a working metric intact when a different metric on the same subscription is malformed', async () => {
        const fetchCosts = vi.fn().mockResolvedValue({
            data: [
                {
                    timeframe_end: '2026-09-01T00:00:00+00:00',
                    per_price_costs: [
                        {
                            price_id: 'price_1',
                            subtotal: 'n/a',
                            price: { price_type: 'usage_price', currency: 'USD', name: 'Sync records', billable_metric: { id: 'AinLoHESvrXqhEig' } }
                        },
                        {
                            price_id: 'price_2',
                            subtotal: '2.24',
                            price: { price_type: 'usage_price', currency: 'USD', name: 'Webhook forwards', billable_metric: { id: 'j46jUSMMya8jqhkR' } }
                        }
                    ]
                }
            ]
        });

        const result = (await clientWithCosts(fetchCosts).getPeriodCosts('sub_1')).unwrap();
        expect(result?.metrics).toEqual({ webhook_forwards: 224 });
        expect(result?.malformedMetrics).toEqual(['records']);
    });
});

function clientFetching(fetch: ReturnType<typeof vi.fn>) {
    const client = new OrbClient();
    (client as unknown as { orbSDK: { subscriptions: { fetch: typeof fetch } } }).orbSDK = { subscriptions: { fetch } };
    return client;
}

describe('OrbClient.getPlanVersion', () => {
    it("returns the subscription's plan version", async () => {
        const fetch = vi.fn().mockResolvedValue({ plan: { version: 3 } });
        expect((await clientFetching(fetch).getPlanVersion('sub_1')).unwrap()).toBe(3);
        expect(fetch).toHaveBeenCalledWith('sub_1');
    });

    it('errors when the subscription has no plan', async () => {
        const fetch = vi.fn().mockResolvedValue({ plan: null });
        expect((await clientFetching(fetch).getPlanVersion('sub_1')).isErr()).toBe(true);
    });

    it('errors when Orb fails', async () => {
        const fetch = vi.fn().mockRejectedValue(new Orb.NotFoundError(404, { status: 404 }, 'not found', {}));
        expect((await clientFetching(fetch).getPlanVersion('sub_1')).isErr()).toBe(true);
    });
});
