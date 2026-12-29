import type { DBPlan } from '../plans/db.js';
import type { Feature } from '../syncConfigs/db.js';

export type FunctionRuntime = 'runner' | 'lambda';

export interface RoutingContext {
    plan: DBPlan | null;
    features: Feature[];
}
