import { indexOperations } from '../es/schema.js';
import { client } from '../storage/client.js';

import type { estypes } from '@elastic/elasticsearch';
import type { ConcatOperationList, InsightsHistogramEntry, OperationList, OperationRow } from '@nangohq/types';

const insightsDays = 14;

export function insightsRangeStart(now: Date = new Date()): Date {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    start.setUTCDate(start.getUTCDate() - (insightsDays - 1));
    return start;
}

export async function retrieveInsights(opts: { accountId: number; environmentId: number; types: (OperationList['type'] | ConcatOperationList)[] }) {
    const should: estypes.QueryDslQueryContainer[] = opts.types.map((type) => {
        if (type.includes(':')) {
            const split = type.split(':');
            return { bool: { must: [{ term: { 'operation.type': split[0] } }, { term: { 'operation.action': split[1] } }] } };
        }
        return { term: { 'operation.type': type } };
    });

    const query: estypes.QueryDslQueryContainer = {
        bool: {
            must: [
                { term: { accountId: opts.accountId } },
                { term: { environmentId: opts.environmentId } },
                { range: { createdAt: { gte: insightsRangeStart().toISOString() } } }
            ],
            must_not: { exists: { field: 'parentId' } },
            should,
            minimum_should_match: 1
        }
    };

    const res = await client.search<
        never,
        {
            histogram: estypes.AggregationsDateHistogramAggregate;
        }
    >({
        index: indexOperations.index,
        size: 0,
        aggs: {
            histogram: {
                date_histogram: { field: 'createdAt', calendar_interval: '1d', format: 'yyyy-MM-dd', time_zone: 'UTC' },
                aggs: {
                    state_agg: {
                        terms: { field: 'state' }
                    }
                }
            }
        },
        query
    });

    const agg = res.aggregations!['histogram'];

    const computed: InsightsHistogramEntry[] = [];
    for (const item of agg.buckets as any[]) {
        const states = item.state_agg.buckets as { key: OperationRow['state']; doc_count: number }[];
        const count = (state: OperationRow['state']) => states.find((i) => i.key === state)?.doc_count || 0;
        computed.push({
            key: item.key_as_string,
            total: item.doc_count,
            success: count('success'),
            failed: count('failed'),
            timeout: count('timeout'),
            cancelled: count('cancelled'),
            running: count('running'),
            waiting: count('waiting')
        });
    }

    return {
        items: computed
    };
}
