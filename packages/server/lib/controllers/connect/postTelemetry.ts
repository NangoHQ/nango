import { UAParser } from 'ua-parser-js';
import * as z from 'zod';

import { logContextGetter } from '@nangohq/logs';
import { configService, getProvider, productTracking } from '@nangohq/shared';
import { getLogger, requireEmptyQuery, zodErrorToHTTP } from '@nangohq/utils';

import { providerConfigKeySchema } from '../../helpers/validation.js';
import { isTrackedAuthMode, verificationMethodOf } from '../../middleware/connectionAuthorize.middleware.js';
import { asyncWrapper } from '../../utils/asyncWrapper.js';

import type { RequestLocals } from '../../utils/express.js';
import type { PostPublicConnectTelemetry, Provider } from '@nangohq/types';

const logger = getLogger('connectTelemetry');

export const MAX_CLOCK_SKEW_MS = 2 * 60 * 60 * 1000;

export const bodySchema = z
    .object({
        token: z.string(),
        event: z.enum([
            'open',
            'view:list',
            'view:integration',
            'view:unknown_error',
            'view:credentials_error',
            'view:success',
            'click:integration',
            'click:doc',
            'click:doc_section',
            'click:connect',
            'click:close',
            'click:finish',
            'click:outside',
            'popup:blocked_by_browser',
            'popup:closed_early',
            'view:invalid_field'
        ]),
        // Discard dates too far from the current time to deal with clients with a misconfigured clock
        timestamp: z.coerce.date().refine((date) => Math.abs(date.getTime() - Date.now()) <= MAX_CLOCK_SKEW_MS, {
            message: `timestamp is more than ${MAX_CLOCK_SKEW_MS}ms away from the current time`
        }),
        dimensions: z
            .object({
                integration: providerConfigKeySchema.optional(),
                field: z
                    .string()
                    .regex(/^[\w.-]{1,128}$/)
                    .optional()
            })
            .optional()
    })
    .strict();

const mapEvents: Record<PostPublicConnectTelemetry['Body']['event'], string> = {
    open: 'User opened Connect UI',
    'view:list': 'Viewed list of integration screen',
    'view:integration': 'Viewed integration screen',
    'view:unknown_error': 'Viewed unknown error screen',
    'view:credentials_error': 'Viewed credentials error screen',
    'view:success': 'Viewed success screen',
    'click:integration': 'Clicked an integration',
    'click:doc': 'Clicked global documentation link',
    'click:doc_section': 'Clicked section documentation link',
    'click:connect': 'Clicked button connect',
    'click:close': 'Clicked close',
    'click:finish': 'Clicked finish button to quit',
    'click:outside': 'Clicked outside the UI to quit',
    'popup:blocked_by_browser': 'Popup was blocked by the browser',
    'popup:closed_early': 'Popup was closed by the user before connecting',
    'view:invalid_field': 'Viewed a field rejected for its format'
};

export const postConnectTelemetry = asyncWrapper<PostPublicConnectTelemetry>(async (req, res) => {
    const emptyQuery = requireEmptyQuery(req);
    if (emptyQuery) {
        res.status(400).send({ error: { code: 'invalid_query_params', errors: zodErrorToHTTP(emptyQuery.error) } });
        return;
    }

    const val = bodySchema.safeParse(req.body);
    if (!val.success) {
        res.status(400).send({ error: { code: 'invalid_body', errors: zodErrorToHTTP(val.error) } });
        return;
    }

    const { connectSession, account } = res.locals;
    const body: PostPublicConnectTelemetry['Body'] = val.data;

    const logCtx = logContextGetter.getStateLess({ id: connectSession.operationId!, accountId: account.id });
    switch (body.event) {
        case 'open': {
            const ua = UAParser(req.headers['user-agent']);
            await logCtx.log({
                type: 'log',
                level: 'info',
                createdAt: body.timestamp.toISOString(),
                message: `[UI] ${mapEvents[body.event]}`,
                meta: { browser: ua.browser, os: ua.os, device: ua.device }
            });
            break;
        }

        case 'view:unknown_error':
        case 'view:credentials_error':
        case 'popup:blocked_by_browser':
        case 'popup:closed_early':
            await logCtx.log({
                type: 'log',
                level: 'error',
                createdAt: body.timestamp.toISOString(),
                message: `[UI] ${mapEvents[body.event]} (${body.event})`,
                meta: { ...body.dimensions, event: body.event }
            });
            break;

        default:
            await logCtx.log({
                type: 'log',
                level: 'info',
                createdAt: body.timestamp.toISOString(),
                message: `[UI] ${mapEvents[body.event]} (${body.event})`,
                meta: { ...body.dimensions, event: body.event }
            });
            break;
    }

    if (body.event === 'view:invalid_field') {
        void trackInvalidField({ locals: res.locals, integration: body.dimensions?.integration, field: body.dimensions?.field }).catch((err: unknown) => {
            logger.error('Failed to track invalid field', { error: err });
        });
    }

    res.status(204).send();
});

async function trackInvalidField({ locals, integration, field }: { locals: RequestLocals; integration: string | undefined; field: string | undefined }) {
    const { account, environment, connectSession } = locals;
    if (!environment || !integration || !field) {
        return;
    }

    const config = await configService.getIntegrationSummary(environment.id, integration);
    const provider = config ? getProvider(config.provider) : null;
    if (!config || !provider || !isTrackedAuthMode(provider.auth_mode) || !formFieldsOf(provider).has(field)) {
        return;
    }

    productTracking.track({
        name: 'connections:connection_authorize',
        team: account,
        environment,
        eventProperties: {
            is_success: false,
            error_code: 'invalid_field_format',
            provider: config.provider,
            auth_mode: provider.auth_mode,
            is_connect_session: true,
            is_reconnect: Boolean(connectSession.connectionId),
            verification_method: verificationMethodOf(provider),
            field_name: field
        }
    });
}

function formFieldsOf(provider: Provider): Set<string> {
    return new Set([
        ...Object.keys({ ...provider.credentials, ...provider.integration_config }).map((key) => `credentials.${key}`),
        ...Object.keys(provider.connection_config ?? {}).map((key) => `params.${key}`),
        ...Object.keys(provider.assertion_option ?? {}).map((key) => `assertion_option.${key}`)
    ]);
}
