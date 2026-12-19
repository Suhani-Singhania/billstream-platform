// Typed errors (same set as the Spring exception package). Throw one anywhere and the
// error-handling middleware turns it into the right status code + JSON body.
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export class BadRequestError extends HttpError {
  constructor(message: string) { super(400, message); }
}
export class UnauthorizedError extends HttpError {
  constructor(message = 'Authentication required') { super(401, message); }
}
export class ForbiddenError extends HttpError {
  constructor(message = 'Access denied') { super(403, message); }
}
export class NotFoundError extends HttpError {
  constructor(message = 'Not found') { super(404, message); }
}
export class ConflictError extends HttpError {
  constructor(message: string) { super(409, message); }
}
export class RateLimitError extends HttpError {
  constructor(message: string) { super(429, message); }
}
