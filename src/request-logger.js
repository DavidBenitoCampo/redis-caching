const express = require('express');

const createRequestLogger = (redisClient) => {
  const LOG_KEY = 'request:logs';
  const MAX_LOGS = 200;

  // Middleware
  const middleware = () => {
    return (req, res, next) => {
      const start = Date.now();
      const originalJson = res.json.bind(res);

      let cacheResult = 'N/A';

      res.json = (data) => {
        if (data && data.source === 'cache') cacheResult = 'HIT';
        else if (data && data.source === 'database') cacheResult = 'MISS';
        return originalJson(data);
      };

      res.on('finish', async () => {
        // Skip logging for dashboard static files and the logs endpoint itself
        if (req.path === '/' || req.path.startsWith('/index') || req.path === '/metrics/requests') return;

        const entry = {
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          responseTime: Date.now() - start,
          cacheResult,
          timestamp: new Date().toISOString()
        };

        try {
          await redisClient.lPush(LOG_KEY, JSON.stringify(entry));
          await redisClient.lTrim(LOG_KEY, 0, MAX_LOGS - 1);
        } catch (err) {
          // Silently fail — logging should never crash the app
        }
      });

      next();
    };
  };

  // Router with endpoint
  const router = express.Router();

  router.get('/requests', async (req, res) => {
    const limit = parseInt(req.query.limit) || 50;
    const logs = await redisClient.lRange(LOG_KEY, 0, limit - 1);
    res.json(logs.map(l => JSON.parse(l)));
  });

  return { middleware, router };
};

module.exports = { createRequestLogger };
