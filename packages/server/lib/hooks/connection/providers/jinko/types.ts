// Failure envelope of the Jinko REST API, e.g. `{"error": {"code": "AUTH_REQUIRED", "message": "Invalid or expired API key."}}`
export interface JinkoErrorResponse {
    error?: {
        code?: string;
        message?: string;
    };
}
