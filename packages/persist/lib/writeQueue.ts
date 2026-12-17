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
export interface WriteQueueStats {
    /** Writes queued or running, across every key. */
    pending: number;
    /** Keys with at least one write queued or running. */
    keys: number;
}

export class KeyedWriteQueue {
    private readonly tails = new Map<string, Promise<void>>();
    private readonly depths = new Map<string, number>();
    private pending = 0;

    private readonly maxWaitMs: number;
    private readonly maxDepth: number;
    private readonly onChange: (stats: WriteQueueStats) => void;

    constructor({ maxWaitMs, maxDepth, onChange = () => {} }: { maxWaitMs: number; maxDepth: number; onChange?: (stats: WriteQueueStats) => void }) {
        this.maxWaitMs = maxWaitMs;
        this.maxDepth = maxDepth;
        this.onChange = onChange;
    }

    async run<T>(key: string, fn: () => Promise<T>): Promise<Result<{ value: T; waitMs: number }>> {
        const depth = this.depths.get(key) ?? 0;
        if (depth >= this.maxDepth) {
            return Err(new WriteQueueFullError(key, depth));
        }
        this.depths.set(key, depth + 1);
        this.pending++;
        this.onChange({ pending: this.pending, keys: this.depths.size });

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
            this.pending--;
            this.onChange({ pending: this.pending, keys: this.depths.size });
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
