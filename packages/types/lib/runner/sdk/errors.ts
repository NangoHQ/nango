export declare class ActionError<T = Record<string, unknown>> extends Error {
    type: string;
    payload?: Record<string, unknown>;
    constructor(payload?: T);
}

export declare class FunctionError<T = Record<string, unknown>> extends ActionError<T> {
    constructor(payload?: T);
}

interface ValidationIssue {
    keyword: string;
    instancePath: string;
    schemaPath: string;
    params: Record<string, any>;
    propertyName?: string;
    message?: string;
    schema?: unknown;
    parentSchema?: { id?: string; $id?: string; $schema?: string; [key: string]: any } & ({ $async?: false } | { $async: true });
    data?: unknown;
}

export type ValidateDataError = ValidationIssue | Error;
