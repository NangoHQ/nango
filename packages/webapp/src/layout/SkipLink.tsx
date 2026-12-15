import { Button } from '@nangohq/design-system';

import { focusMainContent, MAIN_CONTENT_ID } from '@/hooks/useFocusMainOnNavigation';

export const SkipLink: React.FC = () => (
    <div className="sr-only focus-within:not-sr-only focus-within:fixed focus-within:top-3 focus-within:left-3 focus-within:z-100">
        <Button asChild variant="primary" size="lg">
            <a
                href={`#${MAIN_CONTENT_ID}`}
                onClick={(event) => {
                    // A hash change goes through the router and adds a history entry.
                    event.preventDefault();
                    focusMainContent({ scroll: true });
                }}
            >
                Skip to main content
            </a>
        </Button>
    </div>
);
