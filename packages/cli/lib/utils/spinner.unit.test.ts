import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Spinner } from './spinner.js';

const oraStarts: string[] = [];

vi.mock('ora', () => {
    return {
        default: (options: { text?: string }) => {
            oraStarts.push(options.text ?? '');
            const spinner = {
                text: options.text ?? '',
                isSpinning: true,
                succeed() {
                    spinner.isSpinning = false;
                    return spinner;
                },
                fail() {
                    spinner.isSpinning = false;
                    return spinner;
                },
                warn() {
                    spinner.isSpinning = false;
                    return spinner;
                },
                info() {
                    spinner.isSpinning = false;
                    return spinner;
                },
                stop() {
                    spinner.isSpinning = false;
                    return spinner;
                },
                stopAndPersist() {
                    spinner.isSpinning = false;
                    return spinner;
                },
                start() {
                    return spinner;
                }
            };
            return { start: () => spinner };
        }
    };
});

const saved = {
    stdoutTty: process.stdout.isTTY,
    stdinTty: process.stdin.isTTY,
    stdoutColumns: process.stdout.columns,
    stderrColumns: process.stderr.columns
};

function setTerminal(tty: boolean, columns: number | undefined, stderrColumns: number | undefined = columns) {
    Object.defineProperty(process.stdout, 'isTTY', { configurable: true, value: tty });
    Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: tty });
    Object.defineProperty(process.stdout, 'columns', { configurable: true, value: columns });
    Object.defineProperty(process.stderr, 'columns', { configurable: true, value: stderrColumns });
}

function restoreTerminal() {
    Object.defineProperty(process.stdout, 'isTTY', { configurable: true, value: saved.stdoutTty });
    Object.defineProperty(process.stdin, 'isTTY', { configurable: true, value: saved.stdinTty });
    Object.defineProperty(process.stdout, 'columns', { configurable: true, value: saved.stdoutColumns });
    Object.defineProperty(process.stderr, 'columns', { configurable: true, value: saved.stderrColumns });
}

describe('Spinner', () => {
    beforeEach(() => {
        oraStarts.length = 0;
    });

    afterEach(() => {
        restoreTerminal();
    });

    it('prints a line and does not start ora when interactive is off', () => {
        setTerminal(true, 80);
        const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const spinner = new Spinner({ interactive: false }).start('Compiling a.ts');
        spinner.succeed();
        expect(oraStarts).toEqual([]);
        expect(log).toHaveBeenCalledWith('✓ Compiling a.ts');
        log.mockRestore();
    });

    it('does not start ora when the terminal width is 0', () => {
        setTerminal(true, 0);
        const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const spinner = new Spinner().start('Compiling a.ts');
        spinner.succeed();
        expect(oraStarts).toEqual([]);
        expect(log).toHaveBeenCalledWith('✓ Compiling a.ts');
        log.mockRestore();
    });

    it('does not start ora when stderr width is 0', () => {
        setTerminal(true, 80, 0);
        const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const spinner = new Spinner().start('Compiling a.ts');
        spinner.succeed();
        expect(oraStarts).toEqual([]);
        log.mockRestore();
    });

    it('keeps a single ora spinner until it stops', () => {
        setTerminal(true, 80);
        const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const spinner = new Spinner();
        const first = spinner.start('Compiling a.ts');
        const second = spinner.start('Compiling b.ts');
        expect(oraStarts).toEqual(['Compiling a.ts']);

        second.succeed();
        expect(log).toHaveBeenCalledWith('✓ Compiling b.ts');
        expect(oraStarts).toEqual(['Compiling a.ts']);

        first.succeed();
        const third = spinner.start('Compiling c.ts');
        third.stop();
        expect(oraStarts).toEqual(['Compiling a.ts', 'Compiling c.ts']);
        log.mockRestore();
    });
});
