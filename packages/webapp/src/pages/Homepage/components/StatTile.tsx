import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface StatTileProps {
    label: string;
    value: string;
    note: string;
    to?: string;
}

export const StatTile: React.FC<StatTileProps> = ({ label, value, note, to }) => {
    const content = (
        <>
            <span className="type-text-regular-xs text-text-secondary">{label}</span>
            <span className="text-ds-2xl font-ds-medium tracking-ds-tight text-text-strong">{value}</span>
            <span className="type-text-regular-xs text-text-muted">{note}</span>
        </>
    );

    const tileClass = 'group relative flex min-w-0 flex-col gap-0.5 border-b border-r border-border-muted px-6 py-3.5';

    if (!to) {
        return <div className={tileClass}>{content}</div>;
    }

    return (
        <Link to={to} className={`${tileClass} focus-default hover:bg-state-hover`}>
            {content}
            <ArrowRight
                className="absolute right-4 top-3.5 size-3.5 text-icon-secondary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                aria-hidden
            />
        </Link>
    );
};
