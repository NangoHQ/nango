import express from 'express';

import { createRoute } from '@nangohq/utils';

import { routeHandler as getHealthHandler } from './routes/getHealth.js';
import { routeHandler as postTasksHandler } from './routes/postTasks.js';

import type { ApiError } from '@nangohq/types';
import type { NextFunction, Request, Response } from 'express';

const maxSizeJsonTask = '50mb';

export const server = express();

createRoute(server, getHealthHandler);
createRoute(server, postTasksHandler, { middleware: [express.json({ limit: maxSizeJsonTask })] });

server.use((_req: Request, res: Response, next: NextFunction) => {
    res.status(404);
    next();
});

server.use((err: unknown, _req: Request, res: Response<ApiError<'invalid_json' | 'request_too_large' | 'server_error'>>, next: NextFunction) => {
    if (err instanceof SyntaxError && 'type' in err && err.type === 'entity.parse.failed') {
        res.status(400).json({ error: { code: 'invalid_json', message: err.message } });
        return;
    }
    if (err instanceof Error && 'type' in err && err.type === 'entity.too.large') {
        res.status(413).json({ error: { code: 'request_too_large', message: `Request is too large (>${maxSizeJsonTask})` } });
        return;
    }
    if (err) {
        res.status(500).json({ error: { code: 'server_error', message: err instanceof Error ? err.message : undefined } });
        return;
    }
    next();
});
