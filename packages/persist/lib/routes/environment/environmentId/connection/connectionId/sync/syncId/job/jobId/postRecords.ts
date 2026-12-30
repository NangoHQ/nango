import { validateRequest } from '@nangohq/utils';

import { persistRecords, recordsPath } from '../../../../../../../../../records.js';
import { recordsRequestParser } from './validate.js';

import type { AuthLocals } from '../../../../../../../../../middleware/auth.middleware.js';
import type { ApiError, Endpoint, MergingStrategy, PostRecordsSuccess } from '@nangohq/types';
import type { EndpointRequest, EndpointResponse, RouteHandler } from '@nangohq/utils';

type PostRecords = Endpoint<{
    Method: typeof method;
    Path: typeof path;
    Params: {
        environmentId: number;
        nangoConnectionId: number;
        syncId: string;
        syncJobId: number;
    };
    Body: {
        model: string;
        records: Record<string, any>[];
        providerConfigKey: string;
        connectionId: string;
        activityLogId: string;
        merging: MergingStrategy;
    };
    Error: ApiError<'post_records_failed'>;
    Success: PostRecordsSuccess;
}>;

const path = recordsPath;
const method = 'POST';

const validate = validateRequest<PostRecords>(recordsRequestParser);

const handler = async (_req: EndpointRequest, res: EndpointResponse<PostRecords, AuthLocals>) => {
    const { nangoConnectionId, syncId, syncJobId }: PostRecords['Params'] = res.locals.parsedParams;
    const { model, records, providerConfigKey, activityLogId, merging }: PostRecords['Body'] = res.locals.parsedBody;
    const { account, environment, plan } = res.locals;
    const result = await persistRecords({
        persistType: 'save',
        accountId: account.id,
        accountUuid: account.uuid,
        environment,
        connectionId: nangoConnectionId,
        providerConfigKey,
        syncId,
        syncJobId,
        model,
        records,
        activityLogId,
        merging: merging,
        plan
    });
    if (result.isOk()) {
        res.status(200).send({ nextMerging: result.value });
    } else {
        res.status(500).json({ error: { code: 'post_records_failed', message: `Failed to save records: ${result.error.message}` } });
    }
    return;
};

export const routeHandler: RouteHandler<PostRecords, AuthLocals> = {
    method,
    path,
    validate,
    handler
};
