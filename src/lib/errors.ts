/** An error that maps directly to an HTTP response. Anything else becomes a generic 500. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    readonly headers?: Record<string, string>,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const unauthorized = (message = "Authentication required"): HttpError =>
  new HttpError(401, "unauthorized", message);

export const invalidCredentials = (): HttpError =>
  new HttpError(401, "invalid_credentials", "Email or password is incorrect");

export const notFound = (message = "Resource not found"): HttpError => new HttpError(404, "not_found", message);

export const conflict = (message: string): HttpError => new HttpError(409, "conflict", message);

export const tooManyRequests = (retryAfterSeconds: number): HttpError =>
  new HttpError(429, "too_many_requests", "Too many failed attempts, please try again later", undefined, {
    "Retry-After": String(retryAfterSeconds),
  });
