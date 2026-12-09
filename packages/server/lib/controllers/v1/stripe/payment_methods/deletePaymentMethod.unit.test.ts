import { beforeEach, describe, expect, it, vi } from 'vitest';

import { deleteStripePaymentMethod } from './deletePaymentMethod.js';

const mocks = vi.hoisted(() => ({ retrieve: vi.fn(), detach: vi.fn(), updatePlan: vi.fn() }));
vi.mock('@nangohq/billing', () => ({
    getStripe: () => ({ paymentMethods: { retrieve: mocks.retrieve, detach: mocks.detach } })
}));
vi.mock('@nangohq/database', () => ({ default: { knex: {} } }));
vi.mock('@nangohq/shared', () => ({ freePlan: { code: 'free' }, updatePlan: mocks.updatePlan }));
vi.mock('@nangohq/utils', () => ({ report: vi.fn(), zodErrorToHTTP: () => [] }));
vi.mock('../../../../env.js', () => ({ envs: { STRIPE_SECRET_KEY: 'sk_test', STRIPE_WEBHOOKS_SECRET: 'whsec_test' } }));
vi.mock('../../../../utils/asyncWrapper.js', () => ({ asyncWrapper: (handler: unknown) => handler }));

function stripeError(message: string, code: string): Error {
    return Object.assign(new Error(message), { code });
}

describe('DELETE /api/v1/stripe/payment_methods', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.updatePlan.mockResolvedValue({ isErr: () => false });
    });

    function response(stripeCustomerId: string | null = 'cus_own') {
        return {
            locals: { plan: { id: 1, name: 'free', stripe_customer_id: stripeCustomerId } },
            status: vi.fn().mockReturnThis(),
            send: vi.fn()
        };
    }

    async function call(res: ReturnType<typeof response>, paymentId = 'pm_123') {
        await deleteStripePaymentMethod({ query: { env: 'dev', payment_id: paymentId } } as never, res as never, vi.fn());
    }

    it('detaches a payment method owned by the account', async () => {
        mocks.retrieve.mockResolvedValue({ id: 'pm_123', customer: 'cus_own' });
        const res = response();
        await call(res);

        expect(mocks.detach).toHaveBeenCalledExactlyOnceWith('pm_123');
        expect(res.status).toHaveBeenCalledWith(200);
    });

    it('refuses a payment method owned by another customer', async () => {
        mocks.retrieve.mockResolvedValue({ id: 'pm_123', customer: 'cus_other' });
        const res = response();
        await call(res);

        expect(mocks.detach).not.toHaveBeenCalled();
        expect(mocks.updatePlan).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.send).toHaveBeenCalledWith({
            error: {
                code: 'invalid_query_params',
                errors: [{ code: 'invalid_payment_method', message: 'Invalid payment method', path: ['payment_id'] }]
            }
        });
    });

    it('refuses an unknown payment method with the same response', async () => {
        mocks.retrieve.mockRejectedValue(stripeError('No such PaymentMethod', 'resource_missing'));
        const unknown = response();
        await call(unknown);

        mocks.retrieve.mockResolvedValue({ id: 'pm_123', customer: 'cus_other' });
        const foreign = response();
        await call(foreign);

        expect(mocks.detach).not.toHaveBeenCalled();
        expect(unknown.status.mock.calls).toEqual(foreign.status.mock.calls);
        expect(unknown.send.mock.calls).toEqual(foreign.send.mock.calls);
    });

    it('passes on other Stripe errors without detaching', async () => {
        mocks.retrieve.mockRejectedValue(stripeError('Request timed out', 'timeout'));
        const res = response();

        await expect(call(res)).rejects.toThrow('Request timed out');
        expect(mocks.detach).not.toHaveBeenCalled();
        expect(res.status).not.toHaveBeenCalled();
    });

    it('refuses when the account has no Stripe customer', async () => {
        const res = response(null);
        await call(res);

        expect(mocks.retrieve).not.toHaveBeenCalled();
        expect(mocks.detach).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
    });
});
