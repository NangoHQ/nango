import { QueryClientProvider, QueryErrorResetBoundary } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { useSearchParam } from 'react-use';

import { TooltipProvider } from '@nangohq/design-system';

import { I18nProvider } from './lib/i18n';
import { getLanguage } from './lib/i18n/utils.js';
import { queryClient } from './lib/query.js';
import { router } from './lib/routes.js';

export const App: React.FC = () => {
    const languageParam = useSearchParam('lang');
    const language = getLanguage(languageParam);

    return (
        <QueryErrorResetBoundary>
            <QueryClientProvider client={queryClient}>
                <I18nProvider defaultLanguage={language}>
                    <TooltipProvider>
                        <RouterProvider router={router} />
                    </TooltipProvider>
                </I18nProvider>
            </QueryClientProvider>
        </QueryErrorResetBoundary>
    );
};
