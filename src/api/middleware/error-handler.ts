import type { ErrorHandler } from 'hono';
import { NotFoundError, ValidationError, PermissionDeniedError } from '../../shared/errors';

/**
 * Global error handler. Maps custom error types to HTTP status codes.
 *
 * NotFoundError         → 404
 * ValidationError       → 400 (include .details in response)
 * PermissionDeniedError → 403
 * Unknown               → 500 (log the error)
 */
export const errorHandler: ErrorHandler = (err, c) => {
  if (err instanceof NotFoundError) {
    return c.json({ error: err.message }, 404);
  }

  if (err instanceof ValidationError) {
    return c.json({ error: err.message, details: err.details }, 400);
  }

  if (err instanceof PermissionDeniedError) {
    return c.json({ error: err.message }, 403);
  }

  console.error('Unhandled error:', err);
  return c.json({ error: 'Internal server error' }, 500);
};
