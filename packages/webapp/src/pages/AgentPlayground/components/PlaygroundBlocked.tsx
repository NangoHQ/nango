import { ArrowUpRight } from 'lucide-react';
import { Helmet } from 'react-helmet';

import { Button } from '@nangohq/design-system';

import { NoticePanel } from '@/components/patterns/NoticePanel';
import DashboardLayout from '@/layout/DashboardLayout';
import { openSupportChat } from '@/utils/support';

export type PlaygroundBlockedReason = 'not_available' | 'not_set_up' | 'role';

const SETUP_DOCS_URL = 'https://nango.dev/docs/guides/platform/self-hosting/self-managed#agent-playground';

export const PlaygroundBlocked: React.FC<{ reason: PlaygroundBlockedReason }> = ({ reason }) => (
    <DashboardLayout>
        <Helmet>
            <title>Agent Playground - Nango</title>
        </Helmet>
        <BlockedNotice reason={reason} />
    </DashboardLayout>
);

const BlockedNotice: React.FC<{ reason: PlaygroundBlockedReason }> = ({ reason }) => {
    switch (reason) {
        case 'not_available':
            return (
                <NoticePanel title="Agent Playground isn't available">
                    <div className="flex flex-col items-center gap-4">
                        <p>{`The Agent Playground is turned off for your account. Contact us if you'd like to use it.`}</p>
                        <Button variant="outline" size="md" onClick={openSupportChat}>
                            Contact us
                        </Button>
                    </div>
                </NoticePanel>
            );
        case 'not_set_up':
            return (
                <NoticePanel title="Set up the Agent Playground">
                    <div className="flex flex-col items-center gap-4">
                        <p>Turn on the Agent Playground and add an OpenAI API key to try an agent on your integrations.</p>
                        <Button asChild variant="outline" size="md">
                            <a href={SETUP_DOCS_URL} target="_blank" rel="noopener noreferrer">
                                Read the setup guide <ArrowUpRight />
                            </a>
                        </Button>
                    </div>
                </NoticePanel>
            );
        case 'role':
            return <NoticePanel title="Access denied">{`Your role can't use the Agent Playground in this environment.`}</NoticePanel>;
    }
};
