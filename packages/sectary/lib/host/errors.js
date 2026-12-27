export class SectaryError extends Error {
    code;
    httpStatus;
    details;
    constructor(code, message, httpStatus = 500, details = {}) {
        super(message);
        this.name = 'SectaryError';
        this.code = code;
        this.httpStatus = httpStatus;
        this.details = details;
    }
}
export function errorMessage(error) {
    return error instanceof Error ? error.message : String(error);
}
export function toSectaryError(error) {
    if (error instanceof SectaryError)
        return error;
    return new SectaryError('internal_error', 'internal error', 500);
}
//# sourceMappingURL=errors.js.map