import * as Sentry from '@sentry/react';
import { useEffect } from 'react';
import { createBrowserRouter, createRoutesFromChildren, matchRoutes, useLocation, useNavigationType } from 'react-router-dom';

import { globalEnv } from './env';
import { redactSensitiveProperties, redactSensitiveText } from './sensitive-url';
import { sentryIgnoreErrors } from './sentry-ignore-errors';

/**
 * Auth routes carry tokens in the URL path (NAN-6506). `dataCollection` does not cover url paths,
 * and `httpContextIntegration` attaches `request.url` to errors and transactions alike.
 * Stack frame filenames are left alone: those are script urls, not the document url.
 */
function redactSensitiveEvent<TEvent extends Sentry.Event>(event: TEvent): TEvent {
    if (event.request?.url) {
        event.request.url = redactSensitiveText(event.request.url);
    }
    if (event.request?.headers?.['Referer']) {
        event.request.headers['Referer'] = redactSensitiveText(event.request.headers['Referer']);
    }
    if (event.transaction) {
        event.transaction = redactSensitiveText(event.transaction);
    }
    if (typeof event.message === 'string') {
        event.message = redactSensitiveText(event.message);
    }
    // A captured Error's text lands here rather than in `event.message`.
    for (const exception of event.exception?.values ?? []) {
        if (typeof exception.value === 'string') {
            exception.value = redactSensitiveText(exception.value);
        }
    }

    for (const breadcrumb of event.breadcrumbs ?? []) {
        // Navigation breadcrumbs keep the token in `from`/`to`, fetch ones in `url`.
        redactSensitiveProperties(breadcrumb.data);
    }

    redactSensitiveProperties(event.contexts?.trace?.data);

    for (const span of event.spans ?? []) {
        if (span.description) {
            span.description = redactSensitiveText(span.description);
        }
        redactSensitiveProperties(span.data);
    }

    return event;
}

// The dashboard renders customer-supplied data that can contain PHI (NAN-6428): no session
// replays, no console breadcrumbs, no serialized non-Error throw payloads.
Sentry.init({
    dsn: globalEnv.publicSentryKey,
    enabled: !import.meta.env.DEV,
    environment: globalEnv.environment,
    ignoreErrors: sentryIgnoreErrors,
    integrations: (defaults) => [
        // CultureContext sends the user's timezone, which places them in a region.
        ...defaults.filter((integration) => integration.name !== 'CultureContext'),
        Sentry.reactRouterV6BrowserTracingIntegration({
            useEffect,
            useLocation,
            useNavigationType,
            createRoutesFromChildren,
            matchRoutes
        })
    ],
    tracePropagationTargets: [/^https:\/\/api.nango\.dev/],
    tracesSampleRate: 0.1,
    // beforeSendTransaction, which redacts auth tokens, only runs with static traces.
    traceLifecycle: 'static',
    maxBreadcrumbs: 50,
    // Every category defaults to on. Sentry derives the browser and OS from User-Agent, so that header stays.
    dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: { request: { allow: ['User-Agent', 'Referer'] }, response: false },
        httpBodies: []
    },
    // sentryIgnoreErrors and existing issue grouping match the browser's exact fetch error text.
    enhanceFetchErrorMessages: 'report-only',
    beforeSend(event) {
        if (event.extra) {
            delete event.extra['__serialized__'];
        }
        return redactSensitiveEvent(event);
    },
    beforeSendTransaction(event) {
        return redactSensitiveEvent(event);
    },
    beforeBreadcrumb(breadcrumb) {
        if (breadcrumb.category === 'console') {
            return null;
        }
        return breadcrumb;
    }
});

export const sentryCreateBrowserRouter = Sentry.wrapCreateBrowserRouterV6(createBrowserRouter);

export const SentryErrorBoundary = Sentry.ErrorBoundary;
