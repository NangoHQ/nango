import type { CreateActionResponse } from './factories/action.js';
import type { CreateFunctionResponse, FunctionRequires, FunctionTriggerDefinition } from './factories/function.js';
import type { CreateOnEventResponse } from './factories/onEvent.js';
import type { CreateSyncResponse } from './factories/sync.js';
import type { ZodCheckpoint, ZodMetadata, ZodModel } from './types.js';
import type * as z from 'zod';

export type { ZodCheckpoint, ZodMetadata, ZodModel } from './types.js';
export * from './legacy/action.js';
export * from './legacy/sync.js';
export * from './factories/sync.js';
export * from './factories/action.js';
export * from './factories/onEvent.js';
export { createFunction, deriveFunctionCapabilities } from './factories/function.js';
export type { CreateFunctionProps, CreateFunctionResponse, FunctionRequires, FunctionTriggerDefinition, HttpResponse } from './factories/function.js';
export { scopes, createTool, reservedToolTagKeys, toolMetaToTags, toolToFunctionProps } from './factories/tool.js';
export type { RequiredScopes } from '@nangohq/types';
export type { CreateToolProps, CreateToolResponse, ToolMeta } from './factories/tool.js';
export type { UncontrolledFetchOptions, UncontrolledFetchRedirect } from '@nangohq/types';
export type { NangoActionBase as NangoAction } from './legacy/action.js';
export type { NangoSyncBase as NangoSync } from './legacy/sync.js';

type CreateAnyFunctionResponse = CreateFunctionResponse<
    Record<string, ZodModel>,
    z.ZodTypeAny,
    z.ZodTypeAny,
    ZodMetadata,
    ZodCheckpoint,
    FunctionTriggerDefinition | undefined,
    FunctionRequires
>;

export type CreateAnyResponse =
    | CreateSyncResponse<any, ZodMetadata, ZodCheckpoint>
    | CreateActionResponse<any, any, ZodMetadata, ZodCheckpoint>
    | CreateOnEventResponse<ZodMetadata, ZodCheckpoint>
    | CreateAnyFunctionResponse;
