import { Link } from 'lucide-react';

import { CopyButton, copyText, IconButton } from '@nangohq/design-system';

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu';
import { useToast } from '@/hooks/useToast';
import { fixedLabel, freeze, relativeLabel } from '@/utils/timeRange';
import { linkWithTimeRange } from '../filters';

import type { TimeRange, TimeRangePreset } from '@/utils/timeRange';

export const CopyRangeLink: React.FC<{ range: TimeRange; presets: TimeRangePreset[] }> = ({ range, presets }) => {
    const { toast } = useToast();

    if (range.kind === 'fixed') {
        return <CopyButton value={linkWithTimeRange(range)} size="sm" icon="link" label="Copy link" />;
    }

    const copy = async (link: string) => {
        try {
            await copyText(link);
        } catch {
            return;
        }
        toast({ title: 'Link copied', variant: 'success' });
    };

    const frozen = freeze(range);

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <IconButton variant="ghost" size="sm" label="Copy link">
                    <Link />
                </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-max">
                <DropdownMenuItem onSelect={() => void copy(linkWithTimeRange(freeze(range)))} className="flex-col items-start gap-0.5">
                    <span className="text-text-strong">Copy absolute link</span>
                    <span className="type-text-regular-xs text-text-muted tabular-nums">{fixedLabel(frozen.from, frozen.to)}</span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void copy(linkWithTimeRange(range))} className="flex-col items-start gap-0.5">
                    <span className="text-text-strong">Copy relative link</span>
                    <span className="type-text-regular-xs text-text-muted">{relativeLabel(range.ms, presets)} from when it’s opened</span>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
};
