import { useEffect, useState } from 'react';

import { navigationDirection, neighbourId } from '../utils/listNavigation';

interface Options {
    ids: string[];
    selectedId: string | null;
    /** The `data-*` attribute each row carries its id in, such as `data-operation-id`. */
    rowAttribute: string;
    onSelect: (open: boolean, id: string) => void;
    onGoTo: (id: string) => void;
}

function datasetKey(attribute: string): string {
    return attribute.replace(/^data-/, '').replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

export function useListKeyboardNavigation({ ids, selectedId, rowAttribute, onSelect, onGoTo }: Options): { cursorId: string | null } {
    const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);
    useEffect(() => {
        if (selectedId) {
            setLastSelectedId(selectedId);
        }
    }, [selectedId]);
    const cursorId = selectedId ?? (lastSelectedId && ids.includes(lastSelectedId) ? lastSelectedId : null);

    useEffect(() => {
        const key = datasetKey(rowAttribute);
        const focusedRowId = (target: EventTarget | null) =>
            target instanceof HTMLElement ? (target.closest<HTMLElement>(`tr[${rowAttribute}]`)?.dataset[key] ?? null) : null;

        const onKeyDown = (event: KeyboardEvent) => {
            const rowId = focusedRowId(event.target);
            if (event.key === 'Enter' && rowId) {
                event.preventDefault();
                onSelect(rowId !== selectedId, rowId);
                return;
            }
            if (event.key === 'Enter' && !selectedId && cursorId && event.target === document.body) {
                event.preventDefault();
                onSelect(true, cursorId);
                return;
            }
            const direction = navigationDirection(event);
            if (!direction || (!selectedId && !rowId && event.target !== document.body)) {
                return;
            }
            const id = neighbourId(ids, selectedId ?? rowId ?? cursorId, direction);
            if (!id) {
                return;
            }
            event.preventDefault();
            if (selectedId) {
                onGoTo(id);
            } else {
                onSelect(true, id);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [ids, selectedId, cursorId, rowAttribute, onSelect, onGoTo]);

    return { cursorId };
}
