import { Helmet } from 'react-helmet';
import { useSearchParams } from 'react-router-dom';

import { AuthLayout } from '@/layout/AuthLayout';
import { AlreadyClaimed, ClaimFailed, EmailTaken, InvalidLink, LinkExpired } from './components/ClaimStates';
import { ClaimSupport } from './components/ClaimSupport';

/** Where the server sends a Google claim it refused. The URL has no claim token, so there is no way back to the form. */
export const ClaimError: React.FC = () => {
    const [searchParams] = useSearchParams();
    const code = searchParams.get('error');

    return (
        <AuthLayout support={<ClaimSupport />}>
            <Helmet>
                <title>Claim your account - Nango</title>
            </Helmet>
            <ClaimErrorState code={code} />
        </AuthLayout>
    );
};

const ClaimErrorState: React.FC<{ code: string | null }> = ({ code }) => {
    switch (code) {
        case 'invalid_claim_token':
            return <InvalidLink />;
        case 'claim_expired':
            return <LinkExpired />;
        case 'already_claimed':
            return <AlreadyClaimed />;
        case 'user_already_exists':
            return <EmailTaken description="An account with your Google email already exists. Log in to use it." />;
        case 'email_not_verified':
            return <EmailTaken description="An account with your Google email already exists but isn't verified. Verify it, then log in." />;
        default:
            return <ClaimFailed code={code} />;
    }
};
