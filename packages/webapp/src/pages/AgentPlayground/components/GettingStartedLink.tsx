import { ArrowRight, SquareTerminal } from 'lucide-react';
import { useLocalStorage } from 'react-use';

import { ButtonLink } from '@/components/ui/ButtonLink';
import { useAgentGettingStarted } from '@/hooks/useAgentGettingStarted';
import { useMeta } from '@/hooks/useMeta';
import { deriveAgentProgress } from '@/pages/GettingStarted/agentProgress';
import { useStore } from '@/store';
import { LocalStorageKeys } from '@/utils/local-storage';

export function useCanShowGettingStartedLink(env: string): boolean {
    const showGettingStarted = useStore((state) => state.showGettingStarted);
    const { data: meta } = useMeta();
    const isAvailable = showGettingStarted && meta?.data.gettingStartedDismissed === false;
    const { data } = useAgentGettingStarted({ enabled: isAvailable, poll: false });
    const [promptCopiedByEnv] = useLocalStorage<Record<string, boolean>>(LocalStorageKeys.GettingStartedPromptCopied, {});

    if (!isAvailable || !data) {
        return false;
    }
    return deriveAgentProgress({ progress: data.data, promptCopied: Boolean(promptCopiedByEnv?.[env]) }).install !== 'done';
}

export const GettingStartedLink: React.FC<{ env: string; onClick: () => void }> = ({ env, onClick }) => {
    return (
        <div className="flex min-h-7 shrink-0 items-center gap-2 px-1 pb-2 text-body-medium-regular text-text-secondary motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500">
            <SquareTerminal className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">Add Nango to your own agent</span>
            <span className="ml-auto shrink-0 pl-2">
                <ButtonLink to={`/${env}/getting-started`} variant="ghost" size="sm" onClick={onClick}>
                    Set it up
                    <ArrowRight />
                </ButtonLink>
            </span>
        </div>
    );
};
