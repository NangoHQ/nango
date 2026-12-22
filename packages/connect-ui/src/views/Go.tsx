import { Navigate } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMount } from 'react-use';

import { AuthError } from '@nangohq/frontend';

import { triggerConnection, triggerError } from '@/lib/events';
import { useI18n } from '@/lib/i18n';
import { useNango } from '@/lib/nango';
import { useGlobal } from '@/lib/store';
import { telemetry } from '@/lib/telemetry';
import { getAllowedCallbackOrigin } from '@/lib/utils';
import { AuthFormView } from './go/AuthFormView';
import { FailedView } from './go/FailedView';
import { useFormDefinition, useIntegrationConfigFallbackFields } from './go/formDefinition';
import { opensPopup } from './go/resolveField';
import { SuccessView } from './go/SuccessView';

import type { PopupIssue } from './go/AuthFormView';
import type { FailureReason } from './go/FailedView';
import type { AuthResult } from '@nangohq/frontend';

const generateExternalId = (): string => crypto.randomUUID();

export const Go: React.FC = () => {
    const { isPreview, provider, integration, session, detectClosedAuthWindow, setIsDirty } = useGlobal();
    const nango = useNango();
    const { t } = useI18n();

    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<AuthResult>();
    const [error, setError] = useState<string | null>(null);
    const [failure, setFailure] = useState<FailureReason | null>(null);
    const [popupIssue, setPopupIssue] = useState<PopupIssue | null>(null);

    const integrationConfigFallbackFields = useIntegrationConfigFallbackFields(provider);

    const preconfiguredParams = session && integration ? session.integrations_config_defaults?.[integration.unique_key]?.connection_config || {} : {};
    const initialExternalId = useMemo(() => {
        const value = preconfiguredParams['external_id'] as string | undefined;
        return value && value.length > 0 ? value : generateExternalId();
    }, [preconfiguredParams]);
    const [awsExternalId] = useState(initialExternalId);

    const displayName = useMemo(() => {
        return integration?.display_name ?? provider?.display_name ?? '';
    }, [integration, provider]);

    const docsConnectUrl = useMemo(() => {
        if (!integration?.unique_key) return null;
        return session?.overrides?.[integration.unique_key]?.docs_connect || provider?.docs_connect;
    }, [provider, integration, session]);
    useMount(() => {
        if (integration) {
            telemetry('view:integration', { integration: integration.unique_key });
        }
    });
    useEffect(() => () => nango?.clear(), [nango]);

    const { resolver, shouldAutoTrigger, orderedFields } = useFormDefinition({ provider, integration, preconfiguredParams, integrationConfigFallbackFields });

    const form = useForm<Record<string, unknown>>({
        resolver: resolver,
        mode: 'onChange',
        reValidateMode: 'onChange'
    });
    const isDirty = Object.keys(form.formState.dirtyFields).length;

    const reportedInvalidFields = useRef(new Set<string>());
    const reportInvalidFormat = useCallback(
        (name: string) => {
            if (!integration || reportedInvalidFields.current.has(name)) {
                return;
            }
            const value: unknown = form.getValues(name);
            if (value === undefined || value === '') {
                return;
            }
            if (form.getFieldState(name).error?.type !== 'invalid_format') {
                return;
            }
            reportedInvalidFields.current.add(name);
            telemetry('view:invalid_field', { integration: integration.unique_key, field: name });
        },
        [form, integration]
    );

    useEffect(() => {
        if (isDirty) {
            setIsDirty(true);
        }
    }, [isDirty, setIsDirty]);
    useEffect(() => {
        if (result) {
            telemetry('view:success');
            setIsDirty(false);
        }
    }, [result, setIsDirty]);
    useEffect(() => {
        if (failure) {
            telemetry('view:credentials_error');
        }
    }, [failure]);

    const apiURL = useGlobal((state) => state.apiURL);
    const allowedCallbackOrigin = useMemo(() => getAllowedCallbackOrigin(apiURL), [apiURL]);

    useEffect(() => {
        const sendAck = (evt: MessageEvent) => {
            try {
                if (evt.source && evt.source !== window && typeof (evt.source as Window).postMessage === 'function') {
                    (evt.source as Window).postMessage({ type: 'nango_oauth_callback_ack' }, evt.origin);
                }
            } catch {
                // ignore
            }
        };
        const isAllowedSource = (evt: MessageEvent) => {
            // only messages from the nango callback window  are accepted;
            if (!evt.origin || evt.source === window) return false;
            if (!allowedCallbackOrigin || evt.origin !== allowedCallbackOrigin) return false;
            return true;
        };
        const handleOAuthCallbackError = (evt: MessageEvent) => {
            if (evt.data?.type !== 'nango_oauth_callback_error' || !evt.data?.payload) return;
            if (!isAllowedSource(evt)) return;
            const { message } = evt.data.payload as { message: string; errorType?: string };
            const fallback = t('go.authorizationFailed');
            const displayMessage = message || fallback;
            setLoading(false);
            setFailure('unknown');
            setError(displayMessage);
            triggerError('connection_validation_failed', displayMessage);
            sendAck(evt);
        };
        const handleOAuthCallbackSuccess = (evt: MessageEvent) => {
            if (evt.data?.type !== 'nango_oauth_callback_success') return;
            if (!isAllowedSource(evt)) return;
            sendAck(evt);
        };
        window.addEventListener('message', handleOAuthCallbackError);
        window.addEventListener('message', handleOAuthCallbackSuccess);
        return () => {
            window.removeEventListener('message', handleOAuthCallbackError);
            window.removeEventListener('message', handleOAuthCallbackSuccess);
        };
    }, [t, allowedCallbackOrigin]);

    const onSubmit = useCallback(
        async (v: Record<string, unknown>) => {
            if (isPreview || !integration || loading || !provider || !nango) {
                return;
            }

            const values = v as { credentials: Record<string, string>; params: Record<string, string>; assertion_option?: Record<string, string> };

            telemetry('click:connect');
            setLoading(true);
            setError(null);
            setPopupIssue(null);
            // we don't care if it was already opened
            nango.clear();

            try {
                let res: AuthResult;
                // Legacy stuff because types were mixed together inappropriately
                if (provider.auth_mode === 'NONE') {
                    res = await nango.create(integration.unique_key, { ...values });
                } else if (opensPopup(provider)) {
                    res = await nango.auth(integration.unique_key, {
                        ...values,
                        detectClosedAuthWindow
                    });
                } else {
                    const params = { ...values['params'] };
                    if (provider.auth_mode === 'AWS_SIGV4') {
                        params['external_id'] = awsExternalId;
                    }
                    res = await nango.auth(integration.unique_key, {
                        params,
                        credentials: { ...values['credentials'], type: provider.auth_mode } as Record<string, string>,
                        detectClosedAuthWindow,
                        ...(provider.installation && { installation: provider.installation }),
                        assertionOption: values['assertion_option'] || {}
                    });
                }
                setResult(res);
                triggerConnection(res);
            } catch (err) {
                if (err instanceof AuthError) {
                    if (err.type === 'blocked_by_browser') {
                        telemetry('popup:blocked_by_browser');
                        const errorMsg = t('go.popupBlocked');
                        setPopupIssue('blocked');
                        triggerError(err.type, errorMsg);
                        return;
                    } else if (err.type === 'window_closed') {
                        telemetry('popup:closed_early');
                        const errorMsg = t('go.popupClosed', { provider: displayName });
                        setPopupIssue('closed');
                        triggerError(err.type, errorMsg);
                        return;
                    } else if (err.type === 'connection_test_failed') {
                        setFailure('credentials');
                        setError(err.message || null);
                        triggerError(err.type, t('go.invalidCredentials', { provider: displayName }));
                        return;
                    } else if (err.type === 'connection_validation_failed') {
                        setFailure('credentials');
                        const errorMsg = err.message || t('go.invalidCredentials', { provider: displayName });
                        setError(err.message || null);
                        triggerError(err.type, errorMsg);
                        return;
                    } else if (err.type === 'resource_capped') {
                        setFailure('limit');
                        triggerError(err.type, t('go.resourceCapped'));
                        return;
                    }
                }

                setFailure('unknown');
                const errorMsg = err instanceof Error ? err.message : 'Unknown error';
                setError(errorMsg);
                triggerError(err instanceof AuthError ? err.type : 'unknown_error', errorMsg);
            } finally {
                setLoading(false);
            }
        },
        [provider, integration, loading, nango, t, detectClosedAuthWindow, displayName, awsExternalId]
    );

    const reopenPopup = useCallback(() => {
        const modal = nango?.win?.modal;
        if (modal && !modal.closed) {
            modal.focus();
            return;
        }
        // Without closed-window detection the pending auth never settles, so stop waiting and offer a retry.
        nango?.clear();
        setLoading(false);
        telemetry('popup:closed_early');
        setPopupIssue('closed');
        triggerError('window_closed', t('go.popupClosed', { provider: displayName }));
    }, [nango, t, displayName]);

    if (!provider || !integration) {
        // typescript pleasing or if we enter the URL directly
        return <Navigate search to="/" />;
    }

    if (result) {
        return <SuccessView displayName={displayName} integration={integration} />;
    }

    if (failure) {
        return (
            <FailedView
                displayName={displayName}
                error={error}
                integration={integration}
                reason={failure}
                onRetry={() => {
                    setFailure(null);
                    setError(null);
                }}
            />
        );
    }

    return (
        <AuthFormView
            awsExternalId={awsExternalId}
            displayName={displayName}
            docsConnectUrl={docsConnectUrl}
            form={form}
            integration={integration}
            integrationConfigFallbackFields={integrationConfigFallbackFields}
            loading={loading}
            orderedFields={orderedFields}
            popupIssue={popupIssue}
            preconfiguredParams={preconfiguredParams}
            provider={provider}
            shouldAutoTrigger={shouldAutoTrigger}
            onFieldBlur={reportInvalidFormat}
            onReopenPopup={reopenPopup}
            onSubmit={onSubmit}
        />
    );
};
