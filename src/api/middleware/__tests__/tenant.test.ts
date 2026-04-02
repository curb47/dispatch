import { describe, expect, it } from 'bun:test';
import { Hono } from 'hono';
import { tenantMiddleware } from '../tenant';
import type { AppEnv } from '../../types';

function createTestApp() {
  const app = new Hono<AppEnv>();
  app.use('*', tenantMiddleware);
  app.get('/test', (c) => {
    return c.json({
      tenantId: c.get('tenantId'),
      userId: c.get('userId'),
    });
  });
  return app;
}

describe('tenantMiddleware', () => {
  it('returns 401 when X-Tenant-ID is missing', async () => {
    const app = createTestApp();
    const res = await app.request('/test', {
      headers: { 'X-User-ID': '00000000-0000-0000-0000-000000000001' },
    });
    expect(res.status).toBe(401);
  });

  it('returns 401 when X-User-ID is missing', async () => {
    const app = createTestApp();
    const res = await app.request('/test', {
      headers: { 'X-Tenant-ID': '00000000-0000-0000-0000-000000000001' },
    });
    expect(res.status).toBe(401);
  });

  it('returns 401 when both headers are missing', async () => {
    const app = createTestApp();
    const res = await app.request('/test');
    expect(res.status).toBe(401);
  });

  it('sets tenantId and userId on context when headers present', async () => {
    const app = createTestApp();
    const tenantId = '00000000-0000-0000-0000-000000000001';
    const userId = '00000000-0000-0000-0000-000000000002';

    const res = await app.request('/test', {
      headers: {
        'X-Tenant-ID': tenantId,
        'X-User-ID': userId,
      },
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.tenantId).toBe(tenantId);
    expect(body.userId).toBe(userId);
  });
});
