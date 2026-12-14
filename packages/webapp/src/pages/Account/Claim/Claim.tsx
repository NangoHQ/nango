import { useState } from 'react';
import { Helmet } from 'react-helmet';
import { useParams } from 'react-router-dom';

import { Skeleton } from '@/components/ui/Skeleton';
import { useClaimInfo } from '@/hooks/useAgentSignupClaim';
import { useUser } from '@/hooks/useUser';
import { AuthLayout } from '@/layout/AuthLayout';
import { ClaimForm } from './components/ClaimForm';
import { AlreadyClaimed, CheckYourEmail, EmailTaken, InvalidLink, LinkCheckFailed, LinkExpired, SignedInElsewhere } from './components/ClaimStates';
import { ClaimSupport } from './components/ClaimSupport';

import type { ClaimOutcome } from './components/ClaimForm';

export const Claim: React.FC = () => {
    const { token } = useParams();
    const claimInfo = useClaimInfo(token);
    const { user, loading: isUserLoading } = useUser();
    const [outcome, setOutcome] = useState<ClaimOutcome | null>(null);

    const accountUuid = claimInfo.data?.found ? claimInfo.data.info.account.uuid : undefined;

    return (
        <AuthLayout support={<ClaimSupport accountUuid={accountUuid} />}>
            <Helmet>
                <title>Claim your account - Nango</title>
            </Helmet>
            {renderContent()}
        </AuthLayout>
    );

    function renderContent() {
        if (outcome) {
            switch (outcome.kind) {
                case 'check_email':
                    return <CheckYourEmail uuid={outcome.uuid} email={outcome.email} />;
                case 'email_taken':
                    return <EmailTaken email={outcome.email} />;
                case 'refused':
                    return <RefusedClaim state={outcome.state} />;
            }
        }

        if (!token || claimInfo.isPending || isUserLoading) {
            return <ClaimSkeleton />;
        }
        if (claimInfo.isError) {
            return <LinkCheckFailed onRetry={() => void claimInfo.refetch()} retrying={claimInfo.isFetching} />;
        }
        if (!claimInfo.data.found) {
            return <InvalidLink />;
        }

        const { info } = claimInfo.data;
        if (info.state !== 'unclaimed') {
            return <RefusedClaim state={info.state} />;
        }
        if (user) {
            return <SignedInElsewhere email={user.email} />;
        }
        return <ClaimForm claimToken={token} info={info} onOutcome={setOutcome} />;
    }
};

const RefusedClaim: React.FC<{ state: Extract<ClaimOutcome, { kind: 'refused' }>['state'] }> = ({ state }) => {
    switch (state) {
        case 'expired':
            return <LinkExpired />;
        case 'claimed':
            return <AlreadyClaimed />;
        case 'invalid':
            return <InvalidLink />;
    }
};

const ClaimSkeleton: React.FC = () => (
    <div
        className="flex w-[400px] max-w-full flex-col gap-6 rounded-ds-md border-[0.5px] border-border-default bg-surface-panel p-8 shadow-container-panel"
        aria-busy="true"
        aria-label="Checking the claim link"
    >
        <Skeleton className="h-10" />
        <Skeleton className="h-15" />
        <Skeleton className="h-15" />
        <Skeleton className="h-4" />
    </div>
);
