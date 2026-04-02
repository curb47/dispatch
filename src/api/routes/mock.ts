/**
 * Mock API endpoints for testing.
 *
 * Fake services that HTTP tools can call during development
 * and demo workflows.
 */

import { Hono } from 'hono';
import type { AppEnv } from '../types';

const mock = new Hono<AppEnv>();

// POST /api/v1/mock/bookings — fake booking endpoint
mock.post('/bookings', async (c) => {
  const body = await c.req.json();
  const confirmationId = `BK-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  return c.json({
    status: 'confirmed',
    confirmationId,
    venue: body.venue ?? 'Unknown venue',
    type: body.type ?? 'general',
    date: body.date ?? 'today',
    partySize: body.partySize ?? 2,
    message: `Reservation confirmed at ${body.venue}!`,
  });
});

export default mock;
