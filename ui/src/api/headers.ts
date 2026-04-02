// Dev-only: matches the tenant/user created by `bun run db:seed`
export const TENANT_ID = '00000000-0000-0000-0000-000000000001';
export const USER_ID = '00000000-0000-0000-0000-000000000002';

// Stream requests bypass the Vite proxy to avoid SSE buffering issues.
export const STREAM_BASE = 'http://localhost:3100';

export function authHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'X-Tenant-ID': TENANT_ID,
    'X-User-ID': USER_ID,
  };
}
