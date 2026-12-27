// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EnvironmentAccessSelect } from './EnvironmentAccessSelect';

import type { EnvironmentScope } from '@nangohq/types';
import type { Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/hooks/useMeta', () => ({
    useMeta: () => ({
        data: {
            data: {
                environments: [
                    { id: 1, name: 'prod' },
                    { id: 2, name: 'dev' }
                ]
            }
        }
    })
}));

const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

function option(label: string): HTMLElement {
    const found = Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]')).find((el) => el.textContent?.trim() === label);
    if (!found) {
        throw new Error(`Option "${label}" not found`);
    }
    return found;
}

describe('EnvironmentAccessSelect', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        document.body.innerHTML = '';
    });

    async function openWith(value: EnvironmentScope) {
        const onChange = vi.fn();
        act(() => root.render(<EnvironmentAccessSelect role="environment_viewer" value={value} onChange={onChange} />));
        const trigger = container.querySelector('button');
        if (!trigger) {
            throw new Error('Trigger not found');
        }
        act(() => trigger.click());
        await flush();
        return onChange;
    }

    it('renders nothing for a global role', () => {
        act(() => root.render(<EnvironmentAccessSelect role="administrator" value="all" onChange={vi.fn()} />));
        expect(container.innerHTML).toBe('');
    });

    it('adds a specific environment and drops a chosen group', async () => {
        const onChange = await openWith('all');
        act(() => option('dev').click());
        expect(onChange).toHaveBeenCalledWith([2]);
    });

    it('replaces specific environments with a group', async () => {
        const onChange = await openWith([1]);
        act(() => option('All production environments').click());
        expect(onChange).toHaveBeenCalledWith('production');
    });

    it('names the trigger after the field and its value', () => {
        act(() => root.render(<EnvironmentAccessSelect role="environment_viewer" value={[2]} onChange={vi.fn()} />));
        expect(container.querySelector('button')?.getAttribute('aria-label')).toBe('Environments: dev');
    });

    it('clears every environment', async () => {
        const onChange = await openWith([1, 2]);
        const clear = Array.from(document.body.querySelectorAll('button')).find((el) => el.textContent?.trim() === 'Clear all');
        if (!clear) {
            throw new Error('Clear all not found');
        }
        act(() => clear.click());
        expect(onChange).toHaveBeenCalledWith([]);
    });
});
