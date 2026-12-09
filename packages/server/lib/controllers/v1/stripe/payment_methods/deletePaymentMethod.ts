import * as z from 'zod';

import { getStripe } from '@nangohq/billing';
import db from '@nangohq/database';
import { freePlan, updatePlan } from '@nangohq/shared';
import { report, zodErrorToHTTP } from '@nangohq/utils';

import { envs } from '../../../../env.js';
import { asyncWrapper } from '../../../../utils/asyncWrapper.js';

import type { DeleteStripePayment } from '@nangohq/types';

const schemaQuery = z
    .object({
        env: z.string(),
        payment_id: z.string()
    })
    .strict();
export const deleteStripePaymentMethod = asyncWrapper<DeleteStripePayment>(async (req, res) => {
    if (!envs.STRIPE_SECRET_KEY || !envs.STRIPE_WEBHOOKS_SECRET) {
        res.status(403).send({ error: { code: 'feature_disabled', message: 'feature disabled' } });
        return;
    }

    const { plan } = res.locals;
    if (!plan) {
        res.status(403).send({ error: { code: 'feature_disabled', message: 'feature disabled' } });
        return;
    }

    const valQuery = schemaQuery.safeParse(req.query);
    if (!valQuery.success) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(valQuery.error) } });
        return;
    }

    if (plan.name !== freePlan.code) {
        res.status(400).send({
            error: {
                code: 'invalid_body',
                message: 'Cannot delete payment method with an active subscription. Reach out to support if you need to delete or change your payment method.'
            }
        });
        return;
    }

    const query: DeleteStripePayment['Querystring'] = valQuery.data;

    // Only the account's own saved payment method can be detached. It is stored by the
    // setup_intent.succeeded webhook, so it always belongs to this account's Stripe customer.
    if (!plan.stripe_payment_id || plan.stripe_payment_id !== query.payment_id) {
        res.status(400).send({
            error: {
                code: 'invalid_query_params',
                errors: [{ code: 'invalid_payment_method', message: 'Invalid payment method', path: ['payment_id'] }]
            }
        });
        return;
    }

    const stripe = getStripe();
    await stripe.paymentMethods.detach(query.payment_id);

    const updated = await updatePlan(db.knex, { id: plan.id, stripe_payment_id: null });
    if (updated.isErr()) {
        report('Failed to update plan', { plan });
        res.status(500).send({ error: { code: 'server_error', message: 'failed to update plan' } });
        return;
    }

    res.status(200).send({
        data: {
            deleted: true
        }
    });
});
