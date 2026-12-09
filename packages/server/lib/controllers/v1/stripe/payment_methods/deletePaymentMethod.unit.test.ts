import { beforeEach, describe, expect, it, vi } from 'vitest';

import { deleteStripePaymentMethod } from './deletePaymentMethod.js';

const mocks = vi.hoisted(() => ({ detach: vi.fn(), updatePlan: vi.fn() }));
vi.mock('@nangohq/billing', () => ({
    getStripe: () => ({ paymentMethods: { detach: mocks.detach } })
}));
vi.mock('@nangohq/database', () => ({ default: { knex: {} } }));
vi.mock('@nangohq/shared', () => ({ freePlan: { code: 'free' }, updatePlan: mocks.updatePlan }));
vi.mock('@nangohq/utils', () => ({ report: vi.fn(), zodErrorToHTTP: () => [] }));
vi.mock('../../../../env.js', () => ({ envs: { STRIPE_SECRET_KEY: 'sk_test', STRIPE_WEBHOOKS_SECRET: 'whsec_test' } }));
vi.mock('../../../../utils/asyncWrapper.js', () => ({ asyncWrapper: (handler: unknown) => handler }));

const invalidPaymentMethod = {
    error: {
        code: 'invalid_query_params',
        errors: [{ code: 'invalid_payment_method', message: 'Invalid payment method', path: ['payment_id'] }]
    }
};

describe('DELETE /api/v1/stripe/payment_methods', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.updatePlan.mockResolvedValue({ isErr: () => false });
    });

    function response(stripePaymentId: string | null = 'pm_own') {
        return {
            locals: { plan: { id: 1, name: 'free', stripe_customer_id: 'cus_own', stripe_payment_id: stripePaymentId } },
            status: vi.fn().mockReturnThis(),
            send: vi.fn()
        };
    }

    async function call(res: ReturnType<typeof response>, paymentId: string) {
        await deleteStripePaymentMethod({ query: { env: 'dev', payment_id: paymentId } } as never, res as never, vi.fn());
    }

    it("detaches the account's saved payment method", async () => {
        const res = response();
        await call(res, 'pm_own');

        expect(mocks.detach).toHaveBeenCalledExactlyOnceWith('pm_own');
        expect(mocks.updatePlan).toHaveBeenCalledExactlyOnceWith({}, { id: 1, stripe_payment_id: null });
        expect(res.status).toHaveBeenCalledWith(200);
    });

    it('refuses a payment method owned by another customer', async () => {
        const res = response();
        await call(res, 'pm_other');

        expect(mocks.detach).not.toHaveBeenCalled();
        expect(mocks.updatePlan).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.send).toHaveBeenCalledWith(invalidPaymentMethod);
    });

    it('refuses when the account has no saved payment method', async () => {
        const res = response(null);
        await call(res, 'pm_other');

        expect(mocks.detach).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.send).toHaveBeenCalledWith(invalidPaymentMethod);
    });

    it('refuses an empty payment_id', async () => {
        const res = response();
        await call(res, '');

        expect(mocks.detach).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.send).toHaveBeenCalledWith(invalidPaymentMethod);
    });
});
