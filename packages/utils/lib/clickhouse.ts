import { getLogger } from './logger.js';

const logger = getLogger('clickhouse');

export interface ClickhouseMirror<T> {
    client: T;
    enabled: () => Promise<boolean>;
}

export function clickhouseMirror<T>(url: string | undefined, build: (url: string) => T, enabled: () => Promise<boolean>): ClickhouseMirror<T> | null {
    if (!url) {
        return null;
    }
    try {
        const client = build(url);
        logger.info(`Mirroring ClickHouse writes to ${new URL(url).host}`);
        return { client, enabled };
    } catch (err) {
        // The message alone: a URL parse error carries the whole URL, credentials included.
        logger.error(`Failed to create the ClickHouse mirror client, writing to the primary only: ${err instanceof Error ? err.message : String(err)}`);
        return null;
    }
}
