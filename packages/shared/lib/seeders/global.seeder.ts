import db from '@nangohq/database';

import customerKeyService from '../services/customerKey.service.js';
import { createPlan } from '../services/plans/plans.js';
import secretService from '../services/secret.service.js';
import { createAccount } from './account.seeder.js';
import { createEnvironmentSeed } from './environment.seeder.js';
import { seedUser } from './user.seeder.js';

import type { DBAPISecret, DBCustomerKey, DBEnvironment, DBPlan, DBTeam, DBUser } from '@nangohq/types';

export async function seedAccountEnvAndUser({ plan: planOverride }: { plan?: Partial<DBPlan> } = {}): Promise<{
    account: DBTeam;
    env: DBEnvironment;
    secret: DBAPISecret;
    apiKey: DBCustomerKey;
    user: DBUser;
    plan: DBPlan;
}> {
    const account = await createAccount();
    const env = await createEnvironmentSeed(account.id, 'dev');
    const secret = (await secretService.getDefaultSecretForEnv(db.knex, env)).unwrap();
    const apiKeys = (
        await customerKeyService.search(db.knex, { type: 'environment', environmentId: env.id, accountId: account.id }, { withSecrets: true })
    ).unwrap();
    const apiKey = apiKeys[0]!;
    const plan = (await createPlan(db.knex, { account_id: account.id, name: 'free', can_use_custom_code: true, ...planOverride })).unwrap();
    const user = await seedUser(account.id);
    return { account, env, secret, apiKey, user, plan };
}
