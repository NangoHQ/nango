import { zodResolver } from '@hookform/resolvers/zod';
import { CircleX, ExternalLink, Loader2, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import z from 'zod';

import { Alert, AlertActions, AlertButton, AlertDescription, AlertTitle, Button, InputGroup, InputGroupInput, LinkButton } from '@nangohq/design-system';

import GoogleButton from '@/components/patterns/GoogleButton';
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/Form';
import { useResendVerificationEmail, useSignupAPI } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { Password, passwordSchema } from '@/pages/Account/components/Password';
import { APIError } from '@/utils/api';
import { ensureAwsWafToken, loadAwsWaf } from '@/utils/awsWaf';
import { globalEnv } from '@/utils/env';

import type { ApiInvitation } from '@nangohq/types';

const signupSchema = z.object({
    name: z.string().min(1, 'Name is required'),
    email: z.string().email('Please enter a valid email address'),
    password: passwordSchema
});

type SignupFormData = z.infer<typeof signupSchema>;

export const SignupForm: React.FC<{ invitation?: ApiInvitation; token?: string }> = ({ invitation, token }) => {
    const form = useForm<SignupFormData>({
        resolver: zodResolver(signupSchema),
        defaultValues: {
            name: '',
            email: invitation?.email || '',
            password: ''
        },
        mode: 'onSubmit'
    });

    const navigate = useNavigate();
    const { toast } = useToast();

    const { mutateAsync: signupMutation } = useSignupAPI();
    const { isSubmitting } = form.formState;
    const { mutateAsync: resendVerificationEmailMutation, isPending: isResendingEmail } = useResendVerificationEmail();

    const [serverErrorMessage, setServerErrorMessage] = useState('');
    const [showResendEmail, setShowResendEmail] = useState(false);
    const [showLoginForInvite, setShowLoginForInvite] = useState(false);

    const awsWafUrl = globalEnv.publicAwsWafUrl;

    useEffect(() => {
        if (awsWafUrl) {
            loadAwsWaf(awsWafUrl).catch(() => undefined);
        }
    }, [awsWafUrl]);

    const onSubmitForm = async (data: SignupFormData) => {
        setServerErrorMessage('');
        setShowLoginForInvite(false);
        try {
            if (awsWafUrl) {
                await ensureAwsWafToken(awsWafUrl);
            }
            const res = await signupMutation(token ? { ...data, token } : data);
            if (res.status === 200) {
                const { uuid, verified } = res.json.data;
                if (!verified) {
                    navigate(`/verify-email/${uuid}`);
                } else {
                    navigate('/');
                    if (invitation) {
                        toast({ title: 'You are now a member of the team', variant: 'success' });
                    }
                }
                return;
            }

            if (res.json.error.code === 'user_already_exists' && token) {
                setShowResendEmail(false);
                setShowLoginForInvite(true);
                return;
            }

            setServerErrorMessage(res.json.error.message || 'Issue signing up. Please try again.');
            if (res.json.error.code === 'email_not_verified') {
                setShowResendEmail(true);
            }
        } catch (err) {
            // The browser hides a WAF refusal from us, so it looks like a failed request rather than an API error.
            if (awsWafUrl && !(err instanceof APIError)) {
                setServerErrorMessage("We couldn't complete your signup. Try again, or sign up with Google instead.");
                return;
            }
            setServerErrorMessage('Issue signing up. Please try again.');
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
        } catch (err) {
            if (err instanceof APIError && err.json?.error?.message) {
                setServerErrorMessage(err.json.error.message);
            } else {
                setServerErrorMessage('Issue sending verification email. Please try again.');
            }
        }
        setShowResendEmail(false);
    };

    return (
        <div className="flex flex-col gap-10 w-full">
            <div className="flex flex-col gap-5 w-full">
                {showLoginForInvite && (
                    <Alert variant="danger">
                        <CircleX />
                        <AlertDescription>
                            <span>
                                An account with this email already exists.{' '}
                                <LinkButton asChild size="sm">
                                    <Link to={`/signin?next=/signup/${token}`}>Log in</Link>
                                </LinkButton>{' '}
                                to accept the invitation.
                            </span>
                        </AlertDescription>
                    </Alert>
                )}

                {serverErrorMessage && !showResendEmail && (
                    <Alert variant="danger">
                        <CircleX />
                        <AlertDescription>{serverErrorMessage}</AlertDescription>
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

                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmitForm)} className="w-full flex flex-col gap-5">
                        <FormField
                            control={form.control}
                            name="name"
                            render={({ field, fieldState }) => (
                                <FormItem>
                                    <FormControl>
                                        <InputGroup>
                                            <InputGroupInput placeholder="Name" autoComplete="name" {...field} aria-invalid={!!fieldState.error} />
                                        </InputGroup>
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="email"
                            render={({ field, fieldState }) => (
                                <FormItem>
                                    <FormControl>
                                        <InputGroup>
                                            <InputGroupInput
                                                disabled={!!invitation?.email}
                                                placeholder="Email"
                                                autoComplete="email"
                                                {...field}
                                                aria-invalid={!!fieldState.error}
                                            />
                                        </InputGroup>
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        <FormField control={form.control} name="password" render={() => <Password autoComplete="new-password" />} />

                        <Button type="submit" size="lg" loading={isSubmitting}>
                            {isSubmitting ? 'Signing up...' : 'Sign up'}
                        </Button>
                    </form>
                </Form>
            </div>

            <div className="flex flex-col gap-10 w-full">
                {globalEnv.features.managedAuth && (
                    <div className="flex flex-col gap-5 items-center w-full">
                        <div className="flex items-center justify-center gap-3 w-full">
                            <div className="border-t-[0.5px] border-border-strong w-full"></div>
                            <span className="text-body-medium-regular text-text-secondary shrink-0">or continue with</span>
                            <div className="border-t-[0.5px] border-border-strong w-full"></div>
                        </div>

                        <GoogleButton text="Sign up with Google" setServerErrorMessage={setServerErrorMessage} token={token} />
                    </div>
                )}

                <span className="text-center w-full text-body-medium-regular text-text-muted">
                    By signing up, you agree to our <br />{' '}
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
        </div>
    );
};
