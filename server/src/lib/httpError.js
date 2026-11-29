export class HttpError extends Error {
  constructor(status, code, message, { retryAfter, details } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
    this.details = details;
  }
}
