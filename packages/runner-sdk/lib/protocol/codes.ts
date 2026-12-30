/** Standard JSON-RPC 2.0 error codes used by the peer. */
export const JsonRpcErrorCode = {
    MethodNotFound: -32601,
    InvalidParams: -32602,
    InternalError: -32603
} as const;

/** Nango execution errors use the JSON-RPC server error range (-32099 to -32000). */
export const ExecutionRpcErrorCode = {
    AlreadyActive: -32001,
    UserCodeFailed: -32002,
    SdkCallFailed: -32003,
    InvalidOutput: -32004
} as const;

export type RpcErrorCode = (typeof JsonRpcErrorCode)[keyof typeof JsonRpcErrorCode] | (typeof ExecutionRpcErrorCode)[keyof typeof ExecutionRpcErrorCode];
