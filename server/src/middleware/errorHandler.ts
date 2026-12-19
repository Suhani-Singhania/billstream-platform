import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../lib/errors';

// Replaces Spring's @RestControllerAdvice. Every error ends up here and becomes a consistent JSON
// body with the right status. Express 5 forwards errors thrown in async handlers automatically.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) fields[issue.path.join('.') || 'body'] = issue.message;
    return res.status(400).json({ error: 'Validation failed', fields });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  // Malformed JSON body
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Malformed JSON request body' });
  }
  // Anything unexpected: log the details server-side, never leak them to the client.
  console.error('Unexpected error', err);
  return res.status(500).json({ error: 'An unexpected error occurred. Please try again later.' });
}

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ error: 'Not found' });
}

/** Access log: METHOD /path -> status (ms) */
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  res.on('finish', () => {
    if (process.env.NODE_ENV !== 'test') {
      console.info(`${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - start} ms)`);
    }
  });
  next();
}
