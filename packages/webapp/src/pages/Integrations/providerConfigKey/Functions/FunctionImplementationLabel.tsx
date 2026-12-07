import { Tooltip, TooltipContent, TooltipTrigger } from '@nangohq/design-system';

type Implementation = 'tool' | 'action';

const LABEL: Record<Implementation, string> = { tool: 'Tool', action: 'Action' };

const OWN_TOOLTIP: Record<Implementation, string> = {
    tool: 'Built with createTool.',
    action: 'Built with createAction. Actions are deprecated and have no tags or agent instructions.'
};

const CATALOG_TOOLTIP: Record<Implementation, string> = {
    tool: 'A Nango tool, with tags and agent instructions.',
    action: 'A Nango action that has not been converted to a tool yet. It has no tags or agent instructions.'
};

export function FunctionImplementationLabel({ implementation, own }: { implementation: Implementation; own: boolean }) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <button
                    type="button"
                    className="focus-default cursor-help rounded-ds-xs type-label-sm text-text-default"
                    onClick={(event) => event.stopPropagation()}
                >
                    {LABEL[implementation]}
                </button>
            </TooltipTrigger>
            <TooltipContent side="left">{(own ? OWN_TOOLTIP : CATALOG_TOOLTIP)[implementation]}</TooltipContent>
        </Tooltip>
    );
}
