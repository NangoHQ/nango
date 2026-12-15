import EventEmitter from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';

import { stringifyTask } from '@nangohq/scheduler';
import { metrics } from '@nangohq/utils';

import { validateTask } from './clients/validate.js';
import { envs } from './env.js';
import { GROUP_PREFIX_SEPARATOR } from './scheduler-config.js';
import { logger } from './utils.js';

import type { OrchestratorTask } from './clients/types.js';
import type { Task } from '@nangohq/scheduler';
import type knex from 'knex';

type PgClient = EventEmitter & { query(sql: string, values?: string[]): Promise<unknown> };

class PgEventEmitter extends EventEmitter {
    private knex: knex.Knex;
    private channel: string;
    private client: PgClient | null = null;
    private reconnecting = false;
    private readonly shutdown = new AbortController();

    constructor(
        knex: knex.Knex,
        options: {
            channel: string;
        }
    ) {
        super();

        this.knex = knex;
        this.channel = options.channel;
    }

    async connect(): Promise<void> {
        if (this.client || this.shutdown.signal.aborted) {
            return;
        }

        const client: PgClient = await this.knex.client.acquireRawConnection();
        if (this.shutdown.signal.aborted) {
            await this.closeFailedClient(client);
            return;
        }

        let connectionError: Error | undefined;
        const onConnectionLost = (err: Error) => {
            connectionError ??= err;
            if (this.client === client) {
                void this.reconnect(client, err);
            }
        };
        client.on('error', onConnectionLost);
        client.on('end', () => onConnectionLost(new Error('PostgreSQL connection ended')));
        client.on('notification', (notification: { payload?: string }) => {
            if (this.client === client && notification.payload) {
                super.emit(notification.payload);
            }
        });

        try {
            await client.query(`LISTEN ${this.channel}`);
            if (connectionError) {
                throw connectionError;
            }
        } catch (err) {
            void this.closeFailedClient(client);
            throw err;
        }
        if (this.shutdown.signal.aborted) {
            await this.closeFailedClient(client);
            return;
        }

        this.client = client;
        super.emit('connected');
        logger.info(`Successfully listening to channel: ${this.channel}`);
    }

    private async reconnect(client: PgClient, cause: unknown): Promise<void> {
        if (this.client !== client) {
            return;
        }
        this.client = null;
        logger.error('PostgreSQL listener disconnected; emitting task events locally until reconnected:', cause);
        void this.closeFailedClient(client);
        if (this.reconnecting) {
            return;
        }

        this.reconnecting = true;
        try {
            const { signal } = this.shutdown;
            let delay = 100;
            while (!this.client && !signal.aborted) {
                try {
                    await this.connect();
                } catch (err) {
                    if (signal.aborted) {
                        break;
                    }
                    logger.error('Failed to reconnect to PostgreSQL:', err);
                    await sleep(delay, undefined, { signal }).catch(() => undefined);
                    delay = Math.min(delay * 2, 30_000);
                }
            }
        } finally {
            this.reconnecting = false;
        }
    }

    private async closeFailedClient(client: PgClient): Promise<void> {
        try {
            await this.knex.client.destroyRawConnection(client);
        } catch (err) {
            logger.error(`Error closing PostgreSQL listener for ${this.channel}`, err);
        }
    }

    async disconnect(): Promise<void> {
        this.shutdown.abort();
        const client = this.client;
        this.client = null;
        if (client) {
            try {
                await this.knex.client.destroyRawConnection(client);
                super.emit('disconnected');
                logger.info(`Successfully disconnected from channel: ${this.channel}`);
            } catch (err) {
                logger.error(`Error disconnecting from channel ${this.channel}`, err);
                super.emit('disconnectError', err);
            }
        }
    }

    override emit(event: string): boolean {
        if (!this.client) {
            return this.emitLocally(event);
        }

        if (typeof event !== 'string' || !event.trim()) {
            throw new Error('Event name must be a non-empty string');
        }

        this.notify(event).catch((err: unknown) => {
            logger.error('Error notifying PostgreSQL:', err);
            super.emit('notifyError', err, event);
        });
        return true;
    }

    emitLocally(event: string | symbol, ...args: any[]): boolean {
        const hasListeners = this.listenerCount(event) > 0;
        if (hasListeners) {
            return super.emit(event, ...args);
        }
        return false;
    }

    private async notify(payload: string): Promise<void> {
        const client = this.client;
        if (!client) {
            throw new Error('Not connected to PostgreSQL');
        }

        // Check payload size (PostgreSQL NOTIFY has ~8KB limit)
        const maxPayloadSize = 8_000;
        if (payload.length > maxPayloadSize) {
            const error = new Error(`Payload too large: ${payload.length} bytes (max: ${maxPayloadSize})`);
            super.emit('payloadTooLarge', error, payload);
            throw error;
        }

        try {
            await client.query('SELECT pg_notify($1, $2)', [this.channel, payload]);
        } catch (err: any) {
            if (err.code === 'ECONNRESET' || err.code === 'ENOTCONN') {
                void this.reconnect(client, err);
            }
            throw err;
        }
    }
}

export const taskEvents = {
    taskCreated: (prop: Task | string): string => {
        const groupKey = typeof prop === 'string' ? prop.replaceAll('*', '') : prop.groupKey;
        // If the groupKey contains the separator, we only take the prefix part
        // so that listeners can listen to a group of tasks
        const groupKeyPrefix = groupKey.split(GROUP_PREFIX_SEPARATOR)[0];
        return `task:created:${groupKeyPrefix}`;
    },
    taskCompleted: (prop: Task | string): string | undefined => {
        if (typeof prop === 'string') {
            return `task:completed:${prop}`;
        }

        const res = validateTask(prop);
        if (res.isErr()) {
            return undefined;
        }

        if (shouldListenForCompletion(res.value)) {
            return `task:completed:${prop.id}`;
        }
        return undefined;
    }
};

export class TaskEventsHandler extends PgEventEmitter {
    public readonly onCallbacks: {
        CREATED: (task: Task) => void;
        STARTED: (task: Task) => void;
        SUCCEEDED: (task: Task) => void;
        FAILED: (task: Task) => void;
        EXPIRED: (task: Task) => void;
        CANCELLED: (task: Task) => void;
    };

    // track events that have been emitted so we can suppress duplicates during the throttle period
    private readonly throttleStateByEvent = new Map<string, { suppressed: boolean }>();

    private throttleEmit(event: string, delay: number): void {
        const state = this.throttleStateByEvent.get(event);
        // state for this event already exists. Mark it as suppressed and return.
        if (state) {
            state.suppressed = true;
            return;
        }

        // no state for this event exists. Create one.
        const newState = { suppressed: false };
        this.throttleStateByEvent.set(event, newState);
        // schedule a timeout to clear the state after the delay
        // and emit one trailing event if any new events were suppressed during the delay
        setTimeout(() => {
            this.throttleStateByEvent.delete(event);
            // any new event suppressed during the delay? If so, emit again
            if (newState.suppressed) {
                this.throttleEmit(event, delay);
            }
        }, delay);
        this.emit(event);
    }

    constructor(db: knex.Knex) {
        super(db, { channel: 'nango_task_events' });

        this.onCallbacks = {
            CREATED: (task: Task) => {
                logger.info(`Task created: ${stringifyTask(task)}`);
                metrics.increment(metrics.Types.ORCH_TASKS_CREATED);
                // Throttle dequeue notifications per groupKey prefix to avoid flooding listeners.
                this.throttleEmit(taskEvents.taskCreated(task), envs.ORCHESTRATOR_TASK_CREATED_EVENT_DEBOUNCE_MS);
            },
            STARTED: (task: Task) => {
                logger.info(`Task started: ${stringifyTask(task)}`);
                metrics.increment(metrics.Types.ORCH_TASKS_STARTED);
                // STARTED events are not listen to, so we don't emit them
            },
            SUCCEEDED: (task: Task) => {
                logger.info(`Task succeeded: ${stringifyTask(task)}`);
                metrics.increment(metrics.Types.ORCH_TASKS_SUCCEEDED);
                const event = taskEvents.taskCompleted(task);
                if (event) {
                    this.emit(event);
                }
            },
            FAILED: (task: Task) => {
                logger.error(`Task failed: ${stringifyTask(task)}`);
                metrics.increment(metrics.Types.ORCH_TASKS_FAILED);
                const event = taskEvents.taskCompleted(task);
                if (event) {
                    this.emit(event);
                }
            },
            EXPIRED: (task: Task) => {
                logger.error(`Task expired: ${stringifyTask(task)}`);
                metrics.increment(metrics.Types.ORCH_TASKS_EXPIRED);
                const event = taskEvents.taskCompleted(task);
                if (event) {
                    this.emit(event);
                }
            },
            CANCELLED: (task: Task) => {
                logger.info(`Task cancelled: ${stringifyTask(task)}`);
                metrics.increment(metrics.Types.ORCH_TASKS_CANCELLED);
                const event = taskEvents.taskCompleted(task);
                if (event) {
                    this.emit(event);
                }
            }
        };
    }
}

function shouldListenForCompletion(t: OrchestratorTask): boolean {
    // synchronous action and function tasks are being listened to for completion
    if (t.isFunction() || t.isAction()) {
        return !t.async;
    }
    // onEvent tasks are also being listened to for completion
    if (t.isOnEvent()) {
        return true;
    }
    return false;
}
