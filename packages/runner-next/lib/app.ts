import { getLogger, once } from '@nangohq/utils';

import { envs } from './env.js';
import { server } from './server.js';

const logger = getLogger('RunnerNext');

const api = server.listen(Number(new URL(envs.RUNNER_NEXT_URL).port), () => {
    logger.info(`runner-next ready at ${envs.RUNNER_NEXT_URL}`);
});

// TODO: await in-flight tasks before exiting. Accepted tasks run outside the HTTP lifecycle, so SIGTERM drops them without reporting to jobs.
const close = once(() => {
    logger.info('Closing...');
    api.close(() => process.exit());
});
process.on('SIGINT', close);
process.on('SIGTERM', close);
