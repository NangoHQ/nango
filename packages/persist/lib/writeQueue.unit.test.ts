import { describe, expect, it } from 'vitest';

import { KeyedWriteQueue, WriteQueueFullError, WriteQueueTimeoutError } from './writeQueue.js';

function deferred(): { promise: Promise<void>; resolve: () => void } {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => {
        resolve = r;
    });
    return { promise, resolve };
}

async function flush(): Promise<void> {
    await new Promise((resolve) => setImmediate(resolve));
}

describe('KeyedWriteQueue', () => {
    it('runs writes on the same key one at a time, in arrival order', async () => {
        const queue = new KeyedWriteQueue({ maxWaitMs: 1_000, maxDepth: 100 });
        const order: number[] = [];
        let running = 0;
        let maxRunning = 0;

        const write = (n: number) =>
            queue.run('1:Model', async () => {
                running++;
                maxRunning = Math.max(maxRunning, running);
                await flush();
                order.push(n);
                running--;
                return n;
            });

        const results = await Promise.all([write(1), write(2), write(3)]);

        expect(results.map((r) => r.unwrap().value)).toEqual([1, 2, 3]);
        expect(order).toEqual([1, 2, 3]);
        expect(maxRunning).toBe(1);
    });

    it('runs writes on different keys concurrently', async () => {
        const queue = new KeyedWriteQueue({ maxWaitMs: 1_000, maxDepth: 100 });
        const blocker = deferred();

        const first = queue.run('1:Model', () => blocker.promise);
        const other = await queue.run('2:Model', () => Promise.resolve('done'));

        expect(other.unwrap().value).toBe('done');
        blocker.resolve();
        expect((await first).isOk()).toBe(true);
    });

    it('gives up after the max wait without letting the next write overlap the running one', async () => {
        const queue = new KeyedWriteQueue({ maxWaitMs: 20, maxDepth: 100 });
        const blocker = deferred();
        let thirdStartedWhileFirstRunning = false;
        let firstRunning = true;

        const first = queue.run('1:Model', async () => {
            await blocker.promise;
            firstRunning = false;
        });
        const second = queue.run('1:Model', () => Promise.resolve('never'));
        const secondResult = await second;

        expect(secondResult.isErr()).toBe(true);
        expect(secondResult.isErr() && secondResult.error).toBeInstanceOf(WriteQueueTimeoutError);

        const third = queue.run('1:Model', () => {
            thirdStartedWhileFirstRunning = firstRunning;
            return Promise.resolve();
        });
        await flush();
        blocker.resolve();
        expect((await first).isOk()).toBe(true);
        expect((await third).isOk()).toBe(true);
        expect(thirdStartedWhileFirstRunning).toBe(false);
    });

    it('releases the key when a write throws and forgets idle keys', async () => {
        const queue = new KeyedWriteQueue({ maxWaitMs: 1_000, maxDepth: 100 });

        await expect(queue.run('1:Model', () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
        const next = await queue.run('1:Model', () => Promise.resolve('ok'));
        await flush();

        expect(next.unwrap().value).toBe('ok');
        expect(queue.size()).toBe(0);
    });

    it('reports how many writes on the same key are ahead when a write is queued', async () => {
        const depths: number[] = [];
        const queue = new KeyedWriteQueue({ maxWaitMs: 20, maxDepth: 100, onQueued: (depth) => depths.push(depth) });
        const blocker = deferred();

        const first = queue.run('1:Model', () => blocker.promise);
        const second = queue.run('1:Model', () => Promise.resolve());
        const timedOut = await queue.run('1:Model', () => Promise.resolve());
        await queue.run('2:Model', () => Promise.resolve());
        blocker.resolve();
        await Promise.all([first, second]);
        await queue.run('1:Model', () => Promise.resolve());

        expect(timedOut.isErr()).toBe(true);
        expect(depths).toEqual([0, 1, 2, 0, 0]);
    });

    it('rejects a write right away when too many writes on the same key are already queued', async () => {
        const depths: number[] = [];
        const queue = new KeyedWriteQueue({ maxWaitMs: 1_000, maxDepth: 2, onQueued: (depth) => depths.push(depth) });
        const blocker = deferred();
        let rejectedRan = false;

        const first = queue.run('1:Model', () => blocker.promise);
        const second = queue.run('1:Model', () => Promise.resolve());
        const rejected = await queue.run('1:Model', () => {
            rejectedRan = true;
            return Promise.resolve();
        });
        const otherKey = await queue.run('2:Model', () => Promise.resolve('done'));

        expect(rejected.isErr() && rejected.error).toBeInstanceOf(WriteQueueFullError);
        expect(rejectedRan).toBe(false);
        expect(otherKey.unwrap().value).toBe('done');

        blocker.resolve();
        expect((await first).isOk()).toBe(true);
        expect((await second).isOk()).toBe(true);
        const afterDrain = await queue.run('1:Model', () => Promise.resolve('ok'));
        expect(afterDrain.unwrap().value).toBe('ok');
        expect(depths).toEqual([0, 1, 0, 0]);
    });
});
