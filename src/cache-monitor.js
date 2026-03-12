const express = require('express');

class CacheMonitor {
  constructor(redisClient, metricsHooks = {}) {
    this.client = redisClient;
    this.metricsHooks = metricsHooks;
    this.metrics = {
      hits: 0,
      misses: 0,
      errors: 0
    };
  }

  updateHitRateGauge() {
    if (this.metricsHooks.setHitRate) {
      this.metricsHooks.setHitRate(this.getHitRate());
    }
  }

  recordHit() {
    this.metrics.hits++;
    if (this.metricsHooks.recordHit) this.metricsHooks.recordHit();
    this.updateHitRateGauge();
  }

  recordMiss() {
    this.metrics.misses++;
    if (this.metricsHooks.recordMiss) this.metricsHooks.recordMiss();
    this.updateHitRateGauge();
  }

  recordError() {
    this.metrics.errors++;
    if (this.metricsHooks.recordError) this.metricsHooks.recordError();
    this.updateHitRateGauge();
  }

  getHitRate() {
    const total = this.metrics.hits + this.metrics.misses;
    return total === 0 ? 0 : (this.metrics.hits / total * 100).toFixed(2);
  }

  async getRedisInfo() {
    const info = await this.client.info();
    const stats = await this.client.info('stats');
    return {
      connectedClients: this.parseInfo(info, 'connected_clients'),
      usedMemory: this.parseInfo(info, 'used_memory_human'),
      totalKeys: await this.client.dbSize(),
      keyspaceHits: this.parseInfo(stats, 'keyspace_hits'),
      keyspaceMisses: this.parseInfo(stats, 'keyspace_misses'),
      evictedKeys: this.parseInfo(stats, 'evicted_keys')
    };
  }

  parseInfo(infoString, key) {
    const match = infoString.match(new RegExp(`${key}:([^\\r\\n]+)`));
    return match ? match[1] : 'N/A';
  }

  async getCacheReport() {
    const redisInfo = await this.getRedisInfo();
    const appHitRate = this.getHitRate();
    const redisHits = parseInt(redisInfo.keyspaceHits) || 0;
    const redisMisses = parseInt(redisInfo.keyspaceMisses) || 0;
    const redisTotal = redisHits + redisMisses;
    const redisHitRate = redisTotal === 0 ? 0 : (redisHits / redisTotal * 100).toFixed(2);

    return {
      timestamp: new Date().toISOString(),
      application: {
        hits: this.metrics.hits,
        misses: this.metrics.misses,
        errors: this.metrics.errors,
        hitRate: `${appHitRate}%`
      },
      redis: {
        ...redisInfo,
        hitRate: `${redisHitRate}%`
      },
      recommendations: this.generateRecommendations(redisHitRate, redisInfo)
    };
  }

  generateRecommendations(hitRate, info) {
    const recommendations = [];
    if (parseFloat(hitRate) < 80) {
      recommendations.push('Cache hit rate is below 80%. Consider increasing TTLs or cache warming.');
    }
    const evicted = parseInt(info.evictedKeys) || 0;
    if (evicted > 1000) {
      recommendations.push('High eviction count. Consider increasing maxmemory.');
    }
    return recommendations;
  }

  middleware() {
    return (req, res, next) => {
      const originalJson = res.json.bind(res);
      res.json = (data) => {
        if (data && data.source === 'cache') {
          this.recordHit();
        } else if (data && data.source === 'database') {
          this.recordMiss();
        }
        return originalJson(data);
      };
      next();
    };
  }
}

const createRouter = (client, metricsHooks = {}) => {
  const router = express.Router();
  const monitor = new CacheMonitor(client, metricsHooks);

  router.get('/cache', async (req, res) => {
    try {
      const report = await monitor.getCacheReport();
      res.json(report);
    } catch (err) {
      monitor.recordError();
      res.status(500).json({ error: 'Failed to gather cache metrics' });
    }
  });

  return { router, monitor };
};

module.exports = { CacheMonitor, createRouter };
