import type { MiddlewareHandler } from 'hono';

/**
 * Extracts tenant context from request headers.
 *
 * No authentication — this is a local-first service. Headers are
 * trusted as-is. For production deployments, replace this middleware
 * with JWT/OAuth validation that extracts tenant claims from a token.
 *
 * Expected headers:
 *   X-Tenant-ID: UUID
 *   X-User-ID: UUID
 *
 * Sets on Hono context:
 *   c.get('tenantId') → string
 *   c.get('userId') → string
 */
export const tenantMiddleware: MiddlewareHandler = async (c, next) => {
  const tenantId = c.req.header('X-Tenant-ID');
  const userId = c.req.header('X-User-ID');

  if (!tenantId || !userId) {
    return c.json({ error: 'Missing tenant context' }, 401);
  }

  c.set('tenantId', tenantId);
  c.set('userId', userId);
  await next();
};
