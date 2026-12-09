import { ArrowRight, ArrowUpRight, SquareTerminal, X } from 'lucide-react';
import { useLocalStorage } from 'react-use';

import { IconButton } from '@nangohq/design-system';

import { ButtonLink } from '@/components/ui/ButtonLink';
import { useAgentGettingStarted } from '@/hooks/useAgentGettingStarted';
import { useMeta } from '@/hooks/useMeta';
import { deriveAgentProgress } from '@/pages/GettingStarted/agentProgress';
import { useStore } from '@/store';
import { LocalStorageKeys } from '@/utils/local-storage';

import type { AnalyticsEventProperties } from '@nangohq/types';

export type OwnAgentLinkDestination = AnalyticsEventProperties<'playground:own_agent_link_click'>['destination'];

const AGENT_SESSIONS_DOCS_URL = 'https://nango.dev/docs/guides/agent-sessions';

function useDestination(env: string, isDocsLinkDismissed: boolean): OwnAgentLinkDestination | undefined {
    const showGettingStarted = useStore((state) => state.showGettingStarted);
    const { data: meta } = useMeta();
    const isGettingStartedAvailable = env === 'dev' && showGettingStarted && meta?.data.gettingStartedDismissed === false;
    const { data, isError } = useAgentGettingStarted({ enabled: isGettingStartedAvailable, poll: false });
    const [promptCopiedByEnv] = useLocalStorage<Record<string, boolean>>(LocalStorageKeys.GettingStartedPromptCopied, {});
    const docsDestination = isDocsLinkDismissed ? undefined : 'agent_sessions_docs';

    if (!meta) {
        return undefined;
    }
    if (!isGettingStartedAvailable || isError) {
        return docsDestination;
    }
    if (!data) {
        return undefined;
    }
    const isInstallDone = deriveAgentProgress({ progress: data.data, promptCopied: Boolean(promptCopiedByEnv?.[env]) }).install === 'done';
    return isInstallDone ? docsDestination : 'getting_started';
}

export function useOwnAgentLink(env: string): { destination: OwnAgentLinkDestination | undefined; dismissDocsLink: () => void } {
    const [isDocsLinkDismissed, setDocsLinkDismissed] = useLocalStorage(LocalStorageKeys.PlaygroundDocsLinkDismissed, false);
    const destination = useDestination(env, Boolean(isDocsLinkDismissed));
    return { destination, dismissDocsLink: () => setDocsLinkDismissed(true) };
}

export const OwnAgentLink: React.FC<{ env: string; destination: OwnAgentLinkDestination; onClick: () => void; onDismiss: () => void }> = ({
    env,
    destination,
    onClick,
    onDismiss
}) => {
    return (
        <div className="flex min-h-7 shrink-0 items-center gap-2 px-1 pb-2 text-body-medium-regular text-text-secondary motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500">
            <SquareTerminal className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">Add Nango to your own agent</span>
            <span className="ml-auto shrink-0 pl-2">
                {destination === 'getting_started' ? (
                    <ButtonLink to={`/${env}/getting-started`} variant="ghost" size="sm" onClick={onClick}>
                        Set it up
                        <ArrowRight />
                    </ButtonLink>
                ) : (
                    <span className="flex items-center">
                        <ButtonLink to={AGENT_SESSIONS_DOCS_URL} target="_blank" rel="noreferrer" variant="ghost" size="sm" onClick={onClick}>
                            Read the docs
                            <ArrowUpRight />
                        </ButtonLink>
                        <span className="mr-1 ml-px h-4 w-px bg-border-default" aria-hidden />
                        <IconButton variant="ghost" size="sm" label="Dismiss" onClick={onDismiss}>
                            <X />
                        </IconButton>
                    </span>
                )}
            </span>
        </div>
    );
};
