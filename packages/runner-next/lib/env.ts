import { fileURLToPath } from 'node:url';

import { ENVS, parseEnvs } from '@nangohq/utils';

export const envs = parseEnvs(ENVS.required({ RUNNER_NEXT_URL: true }));

export const coderunnerPath = fileURLToPath(new URL('../../runner-coderunner/dist/main.js', import.meta.url));
