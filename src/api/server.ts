import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { cors } from 'hono/cors';
import pino from 'pino';
import agents from './routes/agents';
import skills from './routes/skills';
import tools from './routes/tools';
import workflows from './routes/workflows';
import execute from './routes/execute';
import route from './routes/route';
import metrics from './routes/metrics';
import mock from './routes/mock';
import { tenantMiddleware } from './middleware/tenant';
import { errorHandler } from './middleware/error-handler';
import { reapStaleExecutions } from '../execution/reaper';

export const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });

const app = new Hono();

// Global middleware
app.use('*', logger());
app.use('*', cors());
app.use('/api/*', tenantMiddleware);
app.onError(errorHandler);

// Health (no auth required)
app.get('/health', (c) => c.json({ status: 'ok', timestamp: new Date().toISOString() }));

// Mock endpoints (no auth — called by HTTP tools)
app.route('/mock', mock);

// Routes
app.route('/api/v1/agents', agents);
app.route('/api/v1/skills', skills);
app.route('/api/v1/tools', tools);
app.route('/api/v1/workflows', workflows);
app.route('/api/v1', execute);
app.route('/api/v1', route);
app.route('/api/v1', metrics);

const port = parseInt(process.env.PORT ?? '3000', 10);
log.info(`Starting server on port ${port}`);

// Reap stale executions from previous crashes on startup
reapStaleExecutions()
  .then((result) => {
    if (result.agentExecutionsCleaned > 0 || result.workflowExecutionsCleaned > 0) {
      log.info(result, 'Reaped stale executions on startup');
    }
  })
  .catch((err) => log.error(err, 'Failed to reap stale executions'));

export default { port, fetch: app.fetch, idleTimeout: 120 };
export { app };
