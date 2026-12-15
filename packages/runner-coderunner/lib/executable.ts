import { runInNewContext } from 'node:vm';

import * as zod from 'zod';

import type { SdkFacade } from '@nangohq/runner-sdk/facade';

export const functionFilename = 'function.cjs';

interface Executable {
    type: 'function';
    exec(nango: SdkFacade, trigger: unknown): unknown;
}

function isExecutable(value: unknown): value is Executable {
    return value !== null && typeof value === 'object' && 'type' in value && value.type === 'function' && 'exec' in value && typeof value.exec === 'function';
}

function vmRequire(moduleName: string): unknown {
    if (moduleName === 'zod') {
        return zod;
    }
    throw new Error(`Module '${moduleName}' is not allowed`);
}

export function createExecutable(code: string): Executable {
    const exported: unknown = runInNewContext(
        `(function (module) {
            'use strict';
            const exports = module.exports;
            ${code}
            return module.exports;
        })({ exports: {} })`,
        { require: vmRequire },
        { filename: functionFilename, contextCodeGeneration: { strings: false, wasm: false } }
    );
    if (exported === null || typeof exported !== 'object' || !('default' in exported) || !isExecutable(exported.default)) {
        throw new Error('Expected a function: a CommonJS default export created with createFunction or createTool');
    }
    return exported.default;
}
