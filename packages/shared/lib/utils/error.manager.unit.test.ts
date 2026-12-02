import { describe, expect, it } from 'vitest';

import { NangoError } from './error.js';
import errorManager from './error.manager.js';

import type { ActionExecutionError } from '@nangohq/types';
import type { Response } from 'express';

function sendNangoError(err: NangoError): { status: number | undefined; body: unknown } {
    const captured: { status: number | undefined; body: unknown } = { status: undefined, body: undefined };
    const res = {
        status(code: number) {
            captured.status = code;
            return res;
        },
        send(body: unknown) {
            captured.body = body;
            return res;
        },
        json(body: unknown) {
            captured.body = body;
            return res;
        }
    };
    errorManager.errResFromNangoErr(res as unknown as Response, err);
    return { status: captured.status, body: JSON.parse(JSON.stringify(captured.body)) };
}

const upstreamResponse = {
    status: 404,
    headers: { 'content-type': 'application/json' },
    body: { message: 'Not Found' }
};

describe('errResFromNangoErr action failure bodies', () => {
    it('sends a thrown ActionError with its payload', () => {
        const expected = {
            error: {
                message: 'The action script failed with a runtime error',
                code: 'action_script_runtime_error',
                payload: { reason: 'ticket_locked' }
            }
        } satisfies ActionExecutionError;

        expect(sendNangoError(new NangoError('action_script_runtime_error', { reason: 'ticket_locked' }))).toStrictEqual({ status: 500, body: expected });
    });

    it('sends a null payload as null', () => {
        const err = new NangoError('action_script_failure', null as unknown as object);
        const expected = {
            error: { message: err.message, code: 'action_script_failure', payload: null }
        } satisfies ActionExecutionError;

        expect(sendNangoError(err)).toStrictEqual({ status: 500, body: expected });
    });

    it('prefixes unknown codes with unhandled_', () => {
        const err = new NangoError('ticket_locked');
        const expected = {
            error: { message: err.message, code: 'unhandled_ticket_locked', payload: {} }
        } satisfies ActionExecutionError;

        expect(sendNangoError(err)).toStrictEqual({ status: 500, body: expected });
    });

    it('sends an HTTP failure with the upstream response and no message', () => {
        const expected = {
            error: {
                payload: upstreamResponse.body,
                code: 'script_http_error',
                upstream: upstreamResponse
            }
        } satisfies ActionExecutionError;

        const err = new NangoError('script_http_error', upstreamResponse.body, 404, { upstream_response: upstreamResponse });
        expect(sendNangoError(err)).toStrictEqual({ status: 424, body: expected });
    });

    it('sends a Nango API rate limit failure with the upstream response in additional_properties', () => {
        const err = new NangoError('script_api_rate_limit_error', upstreamResponse.body, 429, { upstream_response: upstreamResponse });
        const expected = {
            error: {
                message: err.message,
                code: 'script_api_rate_limit_error',
                payload: upstreamResponse.body,
                additional_properties: { upstream_response: upstreamResponse }
            }
        } satisfies ActionExecutionError;

        expect(sendNangoError(err)).toStrictEqual({ status: 424, body: expected });
    });
});
