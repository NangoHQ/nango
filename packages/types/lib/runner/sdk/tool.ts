import type { FunctionTags } from '../../function/config.js';
import type { RequiredScopes } from '../../function/tool.js';

export interface ToolMeta {
    // How and when an agent should use the tool. Can be long.
    instructions?: string;
    // Provider scopes the connection needs. Currently indicative only; not enforced.
    // Use scopes.all(...) for AND, scopes.any(...) for OR, or scopes.none() for no scopes. Omit when unknown.
    requiredScopes?: RequiredScopes;
    tags?: FunctionTags;
}
