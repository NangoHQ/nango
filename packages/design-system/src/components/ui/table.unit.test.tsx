// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Table, TableBody, TableCell, TableRow, TableSortButton } from './table';

import type { Root } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
});

function render(ui: React.ReactNode) {
    act(() => root.render(ui));
}

const row = () => container.querySelector<HTMLTableRowElement>('[data-slot="table-row"]')!;

describe('Table', () => {
    it('lays rows out on the given columns', () => {
        render(
            <Table columns="96px minmax(0,1fr)">
                <TableBody height={120}>
                    <TableRow offset={40}>
                        <TableCell>a</TableCell>
                        <TableCell>b</TableCell>
                    </TableRow>
                </TableBody>
            </Table>
        );
        expect(container.querySelector('table')!.style.getPropertyValue('--table-columns')).toBe('96px minmax(0,1fr)');
        expect(container.querySelector('tbody')!.style.height).toBe('120px');
        expect(row().style.top).toBe('40px');
    });

    it('marks selected and flashing rows only when set', () => {
        render(
            <Table>
                <TableBody>
                    <TableRow selected flash>
                        <TableCell>a</TableCell>
                    </TableRow>
                </TableBody>
            </Table>
        );
        expect(row().dataset['selected']).toBe('true');
        expect(row().dataset['flash']).toBe('true');

        render(
            <Table>
                <TableBody>
                    <TableRow>
                        <TableCell>a</TableCell>
                    </TableRow>
                </TableBody>
            </Table>
        );
        expect(row().hasAttribute('data-selected')).toBe(false);
        expect(row().hasAttribute('data-flash')).toBe(false);
    });

    it('spans every column of a table-layout row', () => {
        render(
            <Table>
                <TableBody>
                    <TableRow>
                        <TableCell fullWidth>a</TableCell>
                    </TableRow>
                </TableBody>
            </Table>
        );
        expect(container.querySelector('td')!.colSpan).toBe(1000);
    });

    it('keeps clicks inside a row’s details from reaching the row', () => {
        let clicks = 0;
        render(
            <Table columns="96px minmax(0,1fr)">
                <TableBody>
                    <TableRow interactive selected onClick={() => clicks++} details={<button type="button">payload</button>}>
                        <TableCell>a</TableCell>
                        <TableCell>b</TableCell>
                    </TableRow>
                </TableBody>
            </Table>
        );
        const details = container.querySelector<HTMLElement>('[data-slot="table-row-details"]')!;
        expect(details.className).not.toContain('bg-state-selected');

        act(() => details.querySelector('button')!.click());
        expect(clicks).toBe(0);

        act(() => container.querySelector<HTMLElement>('[data-slot="table-cell"]')!.click());
        expect(clicks).toBe(1);
    });

    it('links every cell of a row with an href, leaving a plain click to the row', () => {
        let clicks = 0;
        render(
            <Table>
                <TableBody>
                    <TableRow interactive href="/logs?operationId=1" onClick={() => clicks++}>
                        <TableCell>a</TableCell>
                        <TableCell>b</TableCell>
                    </TableRow>
                </TableBody>
            </Table>
        );
        const links = container.querySelectorAll<HTMLAnchorElement>('[data-slot="table-row-link"]');
        expect(links).toHaveLength(2);
        expect(links[0]!.getAttribute('href')).toBe('/logs?operationId=1');

        const plain = new MouseEvent('click', { bubbles: true, cancelable: true });
        act(() => {
            links[0]!.dispatchEvent(plain);
        });
        expect(plain.defaultPrevented).toBe(true);
        expect(clicks).toBe(1);

        const modified = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
        act(() => {
            links[0]!.dispatchEvent(modified);
        });
        expect(modified.defaultPrevented).toBe(false);
        expect(clicks).toBe(1);
    });

    it('hands focus from a row link to its row', () => {
        render(
            <Table>
                <TableBody>
                    <TableRow interactive tabIndex={0} href="/logs?operationId=1">
                        <TableCell>a</TableCell>
                    </TableRow>
                </TableBody>
            </Table>
        );
        act(() => container.querySelector<HTMLAnchorElement>('[data-slot="table-row-link"]')!.focus());
        expect(document.activeElement).toBe(row());
    });

    it('renders no link without an href', () => {
        render(
            <Table>
                <TableBody>
                    <TableRow interactive>
                        <TableCell>a</TableCell>
                    </TableRow>
                </TableBody>
            </Table>
        );
        expect(container.querySelector('[data-slot="table-row-link"]')).toBeNull();
    });
});

describe('TableSortButton', () => {
    it('names the current order and the one a click switches to', () => {
        render(<TableSortButton label="Timestamp" direction="asc" directionLabels={{ asc: 'oldest first', desc: 'newest first' }} />);
        expect(container.querySelector('button')!.getAttribute('aria-label')).toBe('Timestamp, oldest first. Show newest first');
    });
});
