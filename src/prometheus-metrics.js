const client = require('prom-client');

const normalizePath = (path) => {
  if (!path) return 'unknown';
  return path
    .replace(/[0-9a-f]{24,}/gi, ':id')
    .replace(/[0-9]{2,}/g, ':id');
};

const createMetrics = (redisClient) => {
  const register = new client.Registry();
  client.collectDefaultMetrics({ register, prefix: 'app_' });

  const httpRequestsTotal = new client.Counter({
    name: 'http_requests_total',
    help: 'Total number of HTTP requests',
    labelNames: ['method', 'route', 'status_code']
  });

  const httpRequestDurationSeconds = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.3, 0.5, 1, 2, 5]
  });

  const cacheHitsTotal = new client.Counter({
    name: 'cache_hits_total',
    help: 'Total number of cache hits'
  });

  const cacheMissesTotal = new client.Counter({
    name: 'cache_misses_total',
    help: 'Total number of cache misses'
  });

  const cacheErrorsTotal = new client.Counter({
    name: 'cache_errors_total',
    help: 'Total number of cache errors'
  });

  const cacheHitRate = new client.Gauge({
    name: 'cache_hit_rate_percent',
    help: 'Application cache hit rate in percent'
  });

  const redisConnectedClients = new client.Gauge({
    name: 'redis_connected_clients',
    help: 'Number of connected Redis clients',
    async collect() {
      try {
        const info = await redisClient.info();
        const match = info.match(/connected_clients:([^\r\n]+)/);
        this.set(match ? Number(match[1]) : 0);
      } catch (err) {
        this.set(0);
      }
    }
  });

  const redisKeyspaceHitsTotal = new client.Gauge({
    name: 'redis_keyspace_hits_total',
    help: 'Total number of keyspace hits reported by Redis',
    async collect() {
      try {
        const stats = await redisClient.info('stats');
        const match = stats.match(/keyspace_hits:([^\r\n]+)/);
        this.set(match ? Number(match[1]) : 0);
      } catch (err) {
        this.set(0);
      }
    }
  });

  const redisKeyspaceMissesTotal = new client.Gauge({
    name: 'redis_keyspace_misses_total',
    help: 'Total number of keyspace misses reported by Redis',
    async collect() {
      try {
        const stats = await redisClient.info('stats');
        const match = stats.match(/keyspace_misses:([^\r\n]+)/);
        this.set(match ? Number(match[1]) : 0);
      } catch (err) {
        this.set(0);
      }
    }
  });

  register.registerMetric(httpRequestsTotal);
  register.registerMetric(httpRequestDurationSeconds);
  register.registerMetric(cacheHitsTotal);
  register.registerMetric(cacheMissesTotal);
  register.registerMetric(cacheErrorsTotal);
  register.registerMetric(cacheHitRate);
  register.registerMetric(redisConnectedClients);
  register.registerMetric(redisKeyspaceHitsTotal);
  register.registerMetric(redisKeyspaceMissesTotal);

  const httpMetricsMiddleware = () => (req, res, next) => {
    const start = process.hrtime.bigint();

    res.on('finish', () => {
      const durationNs = Number(process.hrtime.bigint() - start);
      const routePath = req.route
        ? `${req.baseUrl || ''}${req.route.path || ''}`
        : normalizePath(req.path);
      const labels = {
        method: req.method,
        route: normalizePath(routePath) || 'unknown',
        status_code: String(res.statusCode)
      };

      httpRequestsTotal.inc(labels);
      httpRequestDurationSeconds.observe(labels, durationNs / 1e9);
    });

    next();
  };

  return {
    register,
    contentType: register.contentType,
    httpMetricsMiddleware,
    cacheMetrics: {
      recordHit: () => cacheHitsTotal.inc(),
      recordMiss: () => cacheMissesTotal.inc(),
      recordError: () => cacheErrorsTotal.inc(),
      setHitRate: (value) => cacheHitRate.set(Number(value) || 0)
    }
  };
};

module.exports = { createMetrics };
