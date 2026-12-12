import { zodResolver } from '@hookform/resolvers/zod';
import { CircleX, ExternalLink, Loader2, LogIn, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import z from 'zod';

import { Alert, AlertActions, AlertButton, AlertDescription, AlertTitle, Button, InputGroup, InputGroupInput, LinkButton } from '@nangohq/design-system';

import GoogleButton from '@/components/patterns/GoogleButton';
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/Form';
import { useResendVerificationEmail, useSigninAPI } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import DefaultLayout from '@/layout/DefaultLayout';
import { apiFetch } from '@/utils/api';
import { globalEnv } from '@/utils/env';
import { useSignin } from '@/utils/user';

import type { ApiUser, PostManagedSignup } from '@nangohq/types';

const signinSchema = z.object({
    email: z.string().email('Please enter a valid email address'),
    password: z.string().min(1, 'Password is required')
});

type SigninFormData = z.infer<typeof signinSchema>;

export const Signin: React.FC = () => {
    const hasLocalAuth = globalEnv.features.auth;
    const hasManagedAuth = globalEnv.features.managedAuth;

    const { mutateAsync: signinMutation, isPending } = useSigninAPI();
    const { mutateAsync: resendVerificationEmailMutation, isPending: isResendingEmail } = useResendVerificationEmail();
    const signin = useSignin();
    const navigate = useNavigate();
    const location = useLocation();
    const { toast } = useToast();

    const [searchParams, setSearchParams] = useSearchParams();
    const error = searchParams.get('error');
    const next = searchParams.get('next');
    const inviteToken = next?.match(/^\/signup\/([^/]+)$/)?.[1];
    const consentDestination = next && /^\/oauth\/consent\/[A-Za-z0-9_-]+\/review$/.test(next) ? next : undefined;

    const [errorMessage, setServerErrorMessage] = useState(() => {
        if (error === 'sso_session_expired') {
            return 'Your SSO session has expired or is invalid. Please try again.';
        }
        if (error === 'oauth_signup_not_allowed') {
            return 'This Google account does not have a Nango account. Sign up separately, then restart the authorization request.';
        }
        if (error === 'sso_organization_not_linked') {
            return "Your organization's SSO is not linked to a Nango account yet. Please contact Nango support.";
        }
        if (error === 'disposable_email') {
            return 'Please sign up with a permanent email address.';
        }
        if (error === 'session_expired') {
            return 'Your session has expired. Please sign in again.';
        }
        return '';
    });
    const [showResendEmail, setShowResendEmail] = useState(false);
    const ssoOrganization = searchParams.get('sso_organization');
    const [isStartingSso, setIsStartingSso] = useState(false);

    const continueWithSso = async () => {
        if (!ssoOrganization) {
            return;
        }
        setServerErrorMessage('');
        setIsStartingSso(true);
        const res = await apiFetch('/api/v1/account/managed/signup', {
            method: 'POST',
            body: JSON.stringify({ organizationId: ssoOrganization } satisfies PostManagedSignup['Body'])
        }).catch(() => null);
        if (res?.status === 200) {
            window.location.href = ((await res.json()) as PostManagedSignup['Success']).data.url;
            return;
        }
        setIsStartingSso(false);
        setServerErrorMessage('Issue starting SSO sign-in. Please try again.');
    };

    // Clear the error query param so it doesn't persist on refresh
    useEffect(() => {
        if (error) {
            searchParams.delete('error');
            setSearchParams(searchParams, { replace: true });
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const form = useForm<SigninFormData>({
        resolver: zodResolver(signinSchema),
        defaultValues: {
            email: typeof location.state?.email === 'string' ? location.state.email : '',
            password: ''
        },
        mode: 'onSubmit'
    });

    const onSubmitForm = async (data: SigninFormData) => {
        setServerErrorMessage('');
        try {
            const res = await signinMutation({ email: data.email, password: data.password, returnTo: next ?? undefined });

            if (res.status === 200) {
                if (!('user' in res.json)) {
                    navigate('/signin/mfa');
                    return;
                }
                const user: ApiUser = res.json.user;
                signin(user);
                navigate(res.json.url);
            } else if (res.status === 401) {
                setServerErrorMessage('Invalid email or password.');
                form.resetField('password', { defaultValue: '' });
                form.setFocus('password');
            } else if (res.status === 400) {
                if (res.json.error.code === 'email_not_verified') {
                    setShowResendEmail(true);
                    setServerErrorMessage('Please verify your email before logging in.');
                } else if (res.json.error.code === 'user_suspended') {
                    setShowResendEmail(false);
                    setServerErrorMessage('Your account has been suspended. Please contact support.');
                } else {
                    setServerErrorMessage('Issue logging in. Please try again.');
                }
            }
        } catch {
            setServerErrorMessage('Issue logging in. Please try again.');
        }
    };

    const resendVerificationEmail = async () => {
        setServerErrorMessage('');

        const email = form.getValues('email');

        try {
            await resendVerificationEmailMutation({ email });
            toast({
                title: 'Verification email sent.',
                variant: 'success'
            });
            setShowResendEmail(false);
        } catch {
            setServerErrorMessage('Issue sending verification email. Please try again.');
        }
    };

    return (
        <DefaultLayout className="gap-10">
            <Helmet>
                <title>Sign in - Nango</title>
            </Helmet>

            <div className="flex flex-col items-center gap-5 w-full">
                <div className="flex flex-col gap-3 items-center">
                    <h2 className="text-title-group text-text-strong">Log in to Nango</h2>
                    {!consentDestination &&
                        (hasLocalAuth ? (
                            <span className="text-body-medium-regular text-text-muted">
                                Don&apos;t have an account?{' '}
                                <LinkButton asChild size="lg">
                                    <Link to="/signup">Sign up.</Link>
                                </LinkButton>
                            </span>
                        ) : (
                            <span className="text-body-medium-regular text-text-muted">Continue with Google to access your Nango workspace.</span>
                        ))}
                </div>

                {errorMessage && !showResendEmail && (
                    <Alert variant="danger">
                        <CircleX />
                        <AlertDescription>{errorMessage}</AlertDescription>
                    </Alert>
                )}

                {ssoOrganization && (
                    <Alert variant="warning">
                        <TriangleAlert />
                        <AlertTitle>Sign in with SSO?</AlertTitle>
                        <AlertDescription>Your identity provider sent you here. Continue only if you started this sign-in yourself.</AlertDescription>
                        <AlertActions>
                            <AlertButton onClick={continueWithSso} disabled={isStartingSso}>
                                Continue
                                {isStartingSso ? <Loader2 className="animate-spin" /> : <LogIn />}
                            </AlertButton>
                        </AlertActions>
                    </Alert>
                )}

                {showResendEmail && (
                    <Alert variant="warning">
                        <TriangleAlert />
                        <AlertTitle>Please verify your email</AlertTitle>
                        <AlertDescription>We&apos;ve sent a verification email to {form.getValues('email')}.</AlertDescription>
                        <AlertActions>
                            <AlertButton onClick={resendVerificationEmail} disabled={isResendingEmail}>
                                Resend
                                {isResendingEmail ? <Loader2 className="animate-spin" /> : <ExternalLink />}
                            </AlertButton>
                        </AlertActions>
                    </Alert>
                )}

                {hasLocalAuth && (
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmitForm)} className="w-full flex flex-col gap-5">
                            <div className="w-full flex flex-col gap-2.5">
                                <FormField
                                    control={form.control}
                                    name="email"
                                    render={({ field, fieldState }) => (
                                        <FormItem>
                                            <FormControl>
                                                <InputGroup>
                                                    <InputGroupInput placeholder="Email" autoComplete="email" {...field} aria-invalid={!!fieldState.error} />
                                                </InputGroup>
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <div className="order-3">
                                    <FormField
                                        control={form.control}
                                        name="password"
                                        render={({ field, fieldState }) => (
                                            <FormItem>
                                                <FormControl>
                                                    <InputGroup>
                                                        <InputGroupInput
                                                            placeholder="Password"
                                                            type="password"
                                                            autoComplete="current-password"
                                                            {...field}
                                                            aria-invalid={!!fieldState.error}
                                                        />
                                                    </InputGroup>
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                </div>

                                {/* Using `order` to show this above the password input, but tabbing from email input goes to password input first*/}
                                <div className="self-end order-2">
                                    <LinkButton asChild tone="neutral" size="sm">
                                        <Link to="/forgot-password">Forgot your password?</Link>
                                    </LinkButton>
                                </div>
                            </div>

                            <Button type="submit" size="lg" loading={isPending}>
                                {isPending ? 'Logging in...' : 'Log in'}
                            </Button>
                        </form>
                    </Form>
                )}
            </div>

            <div className="flex flex-col gap-10 w-full">
                {hasManagedAuth && (
                    <div className="flex flex-col gap-5 items-center w-full">
                        {hasLocalAuth && (
                            <div className="flex items-center justify-center gap-3 w-full">
                                <div className="border-t-[0.5px] border-border-strong w-full"></div>
                                <span className="text-body-medium-regular text-text-secondary shrink-0">or continue with</span>
                                <div className="border-t-[0.5px] border-border-strong w-full"></div>
                            </div>
                        )}

                        <GoogleButton
                            text="Sign in with Google"
                            setServerErrorMessage={setServerErrorMessage}
                            token={inviteToken}
                            returnTo={next ?? undefined}
                        />
                    </div>
                )}

                <span className="text-center w-full text-body-medium-regular text-text-muted">
                    By signing in, you agree to our <br />{' '}
                    <LinkButton asChild tone="neutral" size="lg">
                        <a href="https://www.nango.dev/terms" target="_blank" rel="noopener noreferrer">
                            Terms of Service
                        </a>
                    </LinkButton>{' '}
                    and{' '}
                    <LinkButton asChild tone="neutral" size="lg">
                        <a href="https://www.nango.dev/privacy-policy" target="_blank" rel="noopener noreferrer">
                            Privacy Policy
                        </a>
                    </LinkButton>
                    .
                </span>
            </div>
        </DefaultLayout>
    );
};
