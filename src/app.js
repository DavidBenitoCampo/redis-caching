const express = require('express');
const path = require('path');
const redisClient = require('./redis-client');
const db = require('./db');
const { createMetrics } = require('./prometheus-metrics');

const app = express();
const PORT = process.env.PORT || 3000;

(async () => {
  // Connect Redis
  await redisClient.connect();

  // Verify PostgreSQL
  const pgResult = await db.query('SELECT NOW()');
  console.log(`🐘 PostgreSQL connected at ${pgResult.rows[0].now}`);

  // Prometheus instrumentation
  const metrics = createMetrics(redisClient);

  // Mount request logger middleware FIRST (before all routes)
  const { createRequestLogger } = require('./request-logger');
  const { middleware: loggerMiddleware, router: loggerRouter } = createRequestLogger(redisClient);
  app.use(loggerMiddleware());
  app.use(metrics.httpMetricsMiddleware());

  // Mount cache monitor (returns { router, monitor })
  const { createRouter: createMonitorRouter } = require('./cache-monitor');
  const { router: monitorRouter, monitor } = createMonitorRouter(redisClient, metrics.cacheMetrics);

  // Apply cache monitoring middleware globally
  app.use(monitor.middleware());

  // Serve dashboard static files
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Mount all route modules
  const { createRouter: createCacheAsideRouter } = require('./cache-aside');
  const { createRouter: createWriteThroughRouter } = require('./write-through');
  const { createRouter: createInvalidationRouter } = require('./cache-invalidation');
  const { createRouter: createStructuresRouter } = require('./redis-structures');

  app.use('/api', createCacheAsideRouter(redisClient, db));
  app.use('/api', createWriteThroughRouter(redisClient, db));
  app.use('/api/cache', createInvalidationRouter(redisClient));
  app.use('/api', createStructuresRouter(redisClient));

  app.get('/metrics', async (req, res) => {
    res.set('Content-Type', metrics.contentType);
    res.end(await metrics.register.metrics());
  });

  app.use('/metrics', monitorRouter);
  app.use('/metrics', loggerRouter);

  // Health check — pings both Redis and PostgreSQL
  app.get('/health', async (req, res) => {
    const health = { status: 'healthy', uptime: process.uptime(), redis: 'unknown', postgres: 'unknown' };

    try {
      await redisClient.ping();
      health.redis = 'connected';
    } catch (e) {
      health.redis = 'disconnected';
      health.status = 'unhealthy';
    }

    try {
      await db.query('SELECT 1');
      health.postgres = 'connected';
    } catch (e) {
      health.postgres = 'disconnected';
      health.status = 'unhealthy';
    }

    const statusCode = health.status === 'healthy' ? 200 : 503;
    res.status(statusCode).json(health);
  });

  // Graceful shutdown
  const shutdown = async () => {
    console.log('\n🛑 Shutting down gracefully...');
    await redisClient.quit();
    await db.end();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📊 Dashboard:       http://localhost:${PORT}`);
    console.log(`📊 Redis Commander: http://localhost:8081`);
    console.log(`❤️  Health check:    http://localhost:${PORT}/health`);
    console.log(`🧪 Prometheus:      http://localhost:${PORT}/metrics`);
    console.log(`📈 Cache metrics:   http://localhost:${PORT}/metrics/cache`);
    console.log(`📋 Request logs:    http://localhost:${PORT}/metrics/requests`);
  });
})();
