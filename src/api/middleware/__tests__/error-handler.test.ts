import { describe, expect, it } from 'bun:test';
import { Hono } from 'hono';
import { errorHandler } from '../error-handler';
import { NotFoundError, ValidationError, PermissionDeniedError } from '../../../shared/errors';

function createTestApp(errorToThrow: Error) {
  const app = new Hono();
  app.onError(errorHandler);
  app.get('/test', () => {
    throw errorToThrow;
  });
  return app;
}

describe('errorHandler', () => {
  it('maps NotFoundError to 404', async () => {
    const app = createTestApp(new NotFoundError('Agent', '123'));
    const res = await app.request('/test');
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toContain('Agent');
  });

  it('maps ValidationError to 400 with details', async () => {
    const details = { field: 'name', issue: 'required' };
    const app = createTestApp(new ValidationError('Invalid input', details));
    const res = await app.request('/test');
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid input');
    expect(body.details).toEqual(details);
  });

  it('maps PermissionDeniedError to 403', async () => {
    const app = createTestApp(new PermissionDeniedError('Not allowed'));
    const res = await app.request('/test');
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Not allowed');
  });

  it('maps unknown errors to 500', async () => {
    const app = createTestApp(new Error('Something broke'));
    const res = await app.request('/test');
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Internal server error');
  });
});
