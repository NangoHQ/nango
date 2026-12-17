import { Err, Ok } from '@nangohq/utils';

import type { Result } from '@nangohq/utils';

export class WriteQueueTimeoutError extends Error {
    constructor(key: string, waitMs: number) {
        super(`Timed out after ${waitMs}ms waiting for another write on ${key} to finish. Please retry.`);
        this.name = 'WriteQueueTimeoutError';
    }
}

export class WriteQueueFullError extends Error {
    constructor(key: string, maxDepth: number) {
        super(`Too many concurrent writes on ${key}: ${maxDepth} are already waiting. Please retry.`);
        this.name = 'WriteQueueFullError';
    }
}

/**
 * Runs writes that share a key one at a time on this process.
 * Records writes for the same connection and model serialize on a Postgres advisory lock anyway,
 * so waiting here instead keeps the queue out of Postgres, where every waiter holds a backend and its memory.
 */
export class KeyedWriteQueue {
    private readonly tails = new Map<string, Promise<void>>();
    private readonly depths = new Map<string, number>();

    private readonly maxWaitMs: number;
    private readonly maxDepth: number;
    private readonly onQueued: (depth: number) => void;

    constructor({ maxWaitMs, maxDepth, onQueued = () => {} }: { maxWaitMs: number; maxDepth: number; onQueued?: (depth: number) => void }) {
        this.maxWaitMs = maxWaitMs;
        this.maxDepth = maxDepth;
        this.onQueued = onQueued;
    }

    async run<T>(key: string, fn: () => Promise<T>): Promise<Result<{ value: T; waitMs: number }>> {
        const depth = this.depths.get(key) ?? 0;
        if (depth >= this.maxDepth) {
            return Err(new WriteQueueFullError(key, depth));
        }
        this.depths.set(key, depth + 1);
        this.onQueued(depth);

        const previous = this.tails.get(key) ?? Promise.resolve();
        let release!: () => void;
        const current = new Promise<void>((resolve) => {
            release = resolve;
        });
        // A waiter that times out releases right away, but the next one still waits for `previous`.
        const tail = previous.then(() => current);
        this.tails.set(key, tail);
        void tail.then(() => {
            if (this.tails.get(key) === tail) {
                this.tails.delete(key);
            }
        });

        const startedAt = Date.now();
        try {
            const acquired = await waitFor(previous, this.maxWaitMs);
            if (!acquired) {
                return Err(new WriteQueueTimeoutError(key, this.maxWaitMs));
            }
            const waitMs = Date.now() - startedAt;
            return Ok({ value: await fn(), waitMs });
        } finally {
            release();
            const remaining = (this.depths.get(key) ?? 1) - 1;
            if (remaining > 0) {
                this.depths.set(key, remaining);
            } else {
                this.depths.delete(key);
            }
        }
    }

    size(): number {
        return this.tails.size;
    }
}

async function waitFor(promise: Promise<void>, timeoutMs: number): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
    });
    try {
        return await Promise.race([promise.then(() => true as const), timeout]);
    } finally {
        clearTimeout(timer);
    }
}
