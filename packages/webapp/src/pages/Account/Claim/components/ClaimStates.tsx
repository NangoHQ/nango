import { MailCheck, TimerOff, TriangleAlert, Unplug, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert, AlertDescription, Button, InputGroup, InputGroupInput } from '@nangohq/design-system';

import { EmptyState } from '@/components/ui/EmptyState';
import { useResendVerificationEmailByUuid } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { openSupportChat } from '@/utils/support';
import { signout } from '@/utils/user';

const ClaimState: React.FC<Omit<React.ComponentProps<typeof EmptyState>, 'className'>> = (props) => <EmptyState className="py-0" {...props} />;

const SignUpAndLogIn: React.FC = () => (
    <>
        <Button asChild>
            <Link to="/signup">Sign up</Link>
        </Button>
        <Button variant="outline" asChild>
            <Link to="/signin">Log in</Link>
        </Button>
    </>
);

const LogIn: React.FC = () => (
    <Button asChild>
        <Link to="/signin">Log in</Link>
    </Button>
);

const EmailDetail: React.FC<{ email: string; label: string }> = ({ email, label }) => (
    <div className="w-full max-w-88 pt-1">
        <InputGroup>
            <InputGroupInput readOnly value={email} aria-label={label} />
        </InputGroup>
    </div>
);

export const LinkExpired: React.FC = () => (
    <ClaimState
        icon={<TimerOff />}
        title="This claim link has expired"
        description="The account an agent set up for you wasn't claimed in time and is no longer available. Sign up to start from scratch."
        actions={<SignUpAndLogIn />}
    />
);

export const AlreadyClaimed: React.FC = () => (
    <ClaimState icon={<UserCheck />} title="This account was already claimed" description="Log in to access it." actions={<LogIn />} />
);

export const InvalidLink: React.FC = () => (
    <ClaimState
        icon={<Unplug />}
        title="This claim link isn't valid"
        description="It doesn't match any account. Copy the full link again; it may have been cut off."
        actions={<SignUpAndLogIn />}
    />
);

export const LinkCheckFailed: React.FC<{ onRetry: () => void; retrying: boolean }> = ({ onRetry, retrying }) => (
    <ClaimState
        icon={<TriangleAlert />}
        title="We couldn't check this link"
        description="Something went wrong on our side. Try again in a moment. If it keeps failing, contact support."
        actions={
            <>
                <Button onClick={onRetry} loading={retrying}>
                    Try again
                </Button>
                <Button variant="outline" onClick={openSupportChat}>
                    Contact support
                </Button>
            </>
        }
    />
);

export const EmailTaken: React.FC<{ email?: string | undefined; description?: string }> = ({
    email,
    description = 'An account with this email already exists. Log in to use it.'
}) => (
    <ClaimState
        icon={<UserCheck />}
        title="You already have a Nango account"
        description={description}
        detail={email && <EmailDetail email={email} label="Email" />}
        actions={<LogIn />}
    />
);

export const SignedInElsewhere: React.FC<{ email: string }> = ({ email }) => {
    const [signingOut, setSigningOut] = useState(false);

    return (
        <ClaimState
            icon={<UserX />}
            title="You're signed in as someone else"
            description="A Nango user belongs to one account. Sign out to claim this one with another email."
            detail={<EmailDetail email={email} label="Signed in as" />}
            actions={
                <>
                    <Button
                        loading={signingOut}
                        onClick={() => {
                            setSigningOut(true);
                            void signout({ redirectTo: window.location.pathname });
                        }}
                    >
                        Sign out and claim
                    </Button>
                    <Button variant="outline" asChild>
                        <Link to="/">Go to dashboard</Link>
                    </Button>
                </>
            }
        />
    );
};

export const CheckYourEmail: React.FC<{ uuid: string; email: string }> = ({ uuid, email }) => {
    const { toast } = useToast();
    const { mutateAsync: resend, isPending } = useResendVerificationEmailByUuid();
    const [resendFailed, setResendFailed] = useState(false);

    const onResend = async () => {
        setResendFailed(false);
        try {
            await resend({ uuid });
            toast({ title: 'Verification email sent again', variant: 'success' });
        } catch {
            setResendFailed(true);
        }
    };

    return (
        <ClaimState
            icon={<MailCheck />}
            title="Check your email"
            description={`We sent a verification link to ${email}. Open it to sign in to your account.`}
            detail={
                resendFailed && (
                    <div className="w-full max-w-88 pt-1 text-left">
                        <Alert variant="danger">
                            <TriangleAlert />
                            <AlertDescription>We couldn&apos;t send the email again. Try again in a moment.</AlertDescription>
                        </Alert>
                    </div>
                )
            }
            actions={
                <Button variant="outline" onClick={() => void onResend()} loading={isPending}>
                    Resend email
                </Button>
            }
        />
    );
};

function claimFailedDescription(code: string | null): string {
    switch (code) {
        case 'disposable_email':
            return 'Google signed you in with a temporary email address. Open your claim link again and use a permanent one.';
        case 'claim_session_expired':
            return 'Your sign-in with Google took too long or happened in another browser. Open your claim link again to retry.';
        default:
            return 'Open your claim link again to retry. If it keeps failing, contact support.';
    }
}

export const ClaimFailed: React.FC<{ code: string | null }> = ({ code }) => (
    <ClaimState
        icon={<TriangleAlert />}
        title="We couldn't claim the account"
        description={claimFailedDescription(code)}
        actions={
            <Button variant="outline" onClick={openSupportChat}>
                Contact support
            </Button>
        }
    />
);
