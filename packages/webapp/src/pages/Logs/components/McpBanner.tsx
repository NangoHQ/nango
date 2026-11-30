import { ArrowUpRight, Bot } from 'lucide-react';
import { useLocalStorage } from 'react-use';

import { Alert, AlertActions, AlertButton, AlertDescription, AlertTitle } from '@nangohq/design-system';

import { track } from '../../../utils/analytics';
import { LocalStorageKeys } from '../../../utils/local-storage';
import { MANAGEMENT_MCP_SETUP_URL } from '../constants';

export const McpBanner: React.FC = () => {
    const [dismissed, setDismissed] = useLocalStorage(LocalStorageKeys.LogsMcpBannerDismissed, false);

    if (dismissed) {
        return null;
    }

    return (
        <Alert
            variant="neutral"
            size="wide"
            role="note"
            dismissLabel="Dismiss management MCP banner"
            onDismiss={() => {
                track('logs:mcp_dismiss_button_click', {});
                setDismissed(true);
            }}
        >
            <Bot />
            <AlertTitle>Let your agent read these logs.</AlertTitle>
            <AlertDescription>Add the management MCP to your coding agent.</AlertDescription>
            <AlertActions>
                <AlertButton asChild rightIcon={<ArrowUpRight />}>
                    <a href={MANAGEMENT_MCP_SETUP_URL} target="_blank" rel="noreferrer" onClick={() => track('logs:mcp_link_click', {})}>
                        Install management MCP
                    </a>
                </AlertButton>
            </AlertActions>
        </Alert>
    );
};
