import { zodResolver } from '@hookform/resolvers/zod';
import { Bot, CircleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import z from 'zod';

import { Alert, AlertDescription, AlertTitle, Button, FieldSeparator, InputGroup, InputGroupInput, LinkButton } from '@nangohq/design-system';

import { GoogleLogo } from '@/assets/GoogleLogo';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/Form';
import { useClaimAgentSignup, useStartGoogleClaim } from '@/hooks/useAgentSignupClaim';
import { Password, passwordSchema } from '@/pages/Account/components/Password';
import { globalEnv } from '@/utils/env';

import type { AgentSignupClaimState, PostAgentSignupClaimInfo } from '@nangohq/types';

const claimSchema = z.object({
    email: z.string().email('Please enter a valid email address'),
    name: z.string().min(1, 'Name is required'),
    password: passwordSchema
});

type ClaimFormData = z.infer<typeof claimSchema>;

export type ClaimOutcome =
    | { kind: 'check_email'; uuid: string; email: string }
    | { kind: 'email_taken'; email: string }
    | { kind: 'refused'; state: Exclude<AgentSignupClaimState, 'unclaimed'> | 'invalid' };

const refusedStates = {
    invalid_claim_token: 'invalid',
    claim_expired: 'expired',
    already_claimed: 'claimed'
} as const;

const dayFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });

interface ClaimFormProps {
    claimToken: string;
    info: PostAgentSignupClaimInfo['Success']['data'];
    onOutcome: (outcome: ClaimOutcome) => void;
}

export const ClaimForm: React.FC<ClaimFormProps> = ({ claimToken, info, onOutcome }) => {
    const form = useForm<ClaimFormData>({
        resolver: zodResolver(claimSchema),
        defaultValues: { email: '', name: '', password: '' },
        mode: 'onSubmit'
    });
    const { mutateAsync: claim, isPending: isClaiming } = useClaimAgentSignup();
    const { mutate: startGoogleClaim, isPending: isStartingGoogle } = useStartGoogleClaim();
    const [submitFailed, setSubmitFailed] = useState(false);
    const [isRedirectingToGoogle, setIsRedirectingToGoogle] = useState(false);
    const isGoogleBusy = isStartingGoogle || isRedirectingToGoogle;
    const isBusy = isClaiming || isGoogleBusy;

    useEffect(() => {
        const onPageShow = (event: PageTransitionEvent) => {
            if (event.persisted) {
                setIsRedirectingToGoogle(false);
            }
        };
        window.addEventListener('pageshow', onPageShow);
        return () => window.removeEventListener('pageshow', onPageShow);
    }, []);

    const onSubmit = async ({ email, name, password }: ClaimFormData) => {
        setSubmitFailed(false);
        try {
            const result = await claim({ claim_token: claimToken, email, name, password });
            if (result.ok) {
                onOutcome({ kind: 'check_email', uuid: result.data.uuid, email });
                return;
            }

            const { code, message } = result.error;
            if (code === 'user_already_exists') {
                onOutcome({ kind: 'email_taken', email });
            } else if (code === 'invalid_claim_token' || code === 'claim_expired' || code === 'already_claimed') {
                onOutcome({ kind: 'refused', state: refusedStates[code] });
            } else if (code === 'disposable_email' || code === 'email_not_verified') {
                form.setError('email', { message });
            } else {
                setSubmitFailed(true);
            }
        } catch {
            setSubmitFailed(true);
        }
    };

    const onGoogle = () => {
        setSubmitFailed(false);
        startGoogleClaim(
            { claimToken },
            {
                onSuccess: (url) => {
                    setIsRedirectingToGoogle(true);
                    window.location.href = url;
                },
                onError: () => setSubmitFailed(true)
            }
        );
    };

    return (
        <div className="flex w-[400px] max-w-full flex-col gap-6 rounded-ds-md border-[0.5px] border-border-default bg-surface-panel p-8 shadow-container-panel">
            <div className="flex flex-col gap-4">
                <div className="flex size-10 items-center justify-center rounded-ds-sm border border-border-default bg-surface-panel text-icon-default">
                    <Bot className="size-5" />
                </div>
                <div className="flex flex-col gap-2">
                    <h1 className="type-heading-md text-text-strong">Claim your Nango account</h1>
                    <p className="type-text-regular-sm text-text-secondary">
                        An AI agent created this account for you on {dayFormat.format(new Date(info.created_at))}. Claim it by{' '}
                        {dayFormat.format(new Date(info.expires_at))} to keep it and everything in it.
                    </p>
                </div>
            </div>

            {submitFailed && (
                <Alert variant="danger">
                    <CircleAlert />
                    <AlertTitle>We couldn&apos;t claim the account</AlertTitle>
                    <AlertDescription>Something went wrong on our side. Your details are still here. Try again.</AlertDescription>
                </Alert>
            )}

            <Form {...form}>
                <form onSubmit={(event) => void form.handleSubmit(onSubmit)(event)} className="flex flex-col gap-6">
                    <fieldset disabled={isBusy} className="flex flex-col gap-4">
                        <FormField
                            control={form.control}
                            name="email"
                            render={({ field, fieldState }) => (
                                <FormItem>
                                    <FormLabel>Email</FormLabel>
                                    <InputGroup>
                                        <FormControl>
                                            <InputGroupInput type="email" autoComplete="email" {...field} aria-invalid={!!fieldState.error} />
                                        </FormControl>
                                    </InputGroup>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="name"
                            render={({ field, fieldState }) => (
                                <FormItem>
                                    <FormLabel>Name</FormLabel>
                                    <InputGroup>
                                        <FormControl>
                                            <InputGroupInput autoComplete="name" {...field} aria-invalid={!!fieldState.error} />
                                        </FormControl>
                                    </InputGroup>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        <FormField control={form.control} name="password" render={() => <Password label="Password" autoComplete="new-password" />} />
                    </fieldset>

                    <div className="flex flex-col gap-3">
                        <Button type="submit" loading={isClaiming} disabled={isGoogleBusy}>
                            Claim account
                        </Button>
                        {globalEnv.features.managedAuth && (
                            <>
                                <FieldSeparator>or</FieldSeparator>
                                <Button type="button" variant="outline" onClick={onGoogle} loading={isGoogleBusy} disabled={isClaiming}>
                                    <GoogleLogo className="size-4" />
                                    Continue with Google
                                </Button>
                            </>
                        )}
                    </div>
                </form>
            </Form>

            <p className="text-center type-text-regular-xs text-text-secondary">
                By claiming this account, you agree to our{' '}
                <LinkButton asChild size="sm">
                    <a href="https://www.nango.dev/terms" target="_blank" rel="noopener noreferrer">
                        Terms of Service
                    </a>
                </LinkButton>{' '}
                and{' '}
                <LinkButton asChild size="sm">
                    <a href="https://www.nango.dev/privacy-policy" target="_blank" rel="noopener noreferrer">
                        Privacy Policy
                    </a>
                </LinkButton>
                .
            </p>
        </div>
    );
};
