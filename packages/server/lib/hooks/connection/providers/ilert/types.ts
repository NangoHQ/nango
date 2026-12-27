// Error body of the ilert REST API, e.g. `{"status": 403, "code": "KEY_ERROR", "message": "The provided credentials are invalid."}`
export interface IlertErrorResponse {
    status?: number;
    code?: string;
    message?: string;
}
