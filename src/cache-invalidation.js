const express = require('express');

class CacheManager {
  constructor(redisClient) {
    this.client = redisClient;
  }

  // Strategy 1: TTL-based expiration (automatic)
  async setWithTTL(key, value, ttlSeconds) {
    await this.client.setEx(key, ttlSeconds, JSON.stringify(value));
    console.log(`✅ Set ${key} with TTL: ${ttlSeconds}s`);
  }

  // Strategy 2: Pattern-based invalidation
  async invalidatePattern(pattern) {
    const keys = await this.client.keys(pattern);
    if (keys.length > 0) {
      await this.client.del(keys);
      console.log(`🗑️  Invalidated ${keys.length} keys matching: ${pattern}`);
    }
    return keys.length;
  }

  // Strategy 3: Tag-based invalidation
  async setWithTags(key, value, ttl, tags = []) {
    await this.client.setEx(key, ttl, JSON.stringify(value));
    for (const tag of tags) {
      const tagKey = `tag:${tag}`;
      await this.client.sAdd(tagKey, key);
      await this.client.expire(tagKey, ttl);
    }
    console.log(`✅ Set ${key} with tags: ${tags.join(', ')}`);
  }

  async invalidateByTag(tag) {
    const tagKey = `tag:${tag}`;
    const keys = await this.client.sMembers(tagKey);
    if (keys.length > 0) {
      await this.client.del(keys);
      await this.client.del(tagKey);
      console.log(`🗑️  Invalidated ${keys.length} keys with tag: ${tag}`);
    }
    return keys.length;
  }

  // Strategy 4: Conditional invalidation based on version
  async setWithVersion(key, value, ttl, version) {
    const versionedKey = `${key}:v${version}`;
    await this.client.setEx(versionedKey, ttl, JSON.stringify({ ...value, version }));
    await this.client.set(`${key}:version`, version.toString());
    const oldKeys = await this.client.keys(`${key}:v*`);
    for (const oldKey of oldKeys) {
      if (oldKey !== versionedKey) {
        await this.client.del(oldKey);
      }
    }
  }

  async getWithVersion(key) {
    const version = await this.client.get(`${key}:version`);
    if (!version) return null;
    const versionedKey = `${key}:v${version}`;
    const data = await this.client.get(versionedKey);
    return data ? JSON.parse(data) : null;
  }

  // Strategy 5: Cache warming
  async warmCache(keys, fetchFunction) {
    console.log(`🔥 Warming cache for ${keys.length} keys...`);
    const promises = keys.map(async (key) => {
      const data = await fetchFunction(key);
      await this.setWithTTL(key, data, 3600);
    });
    await Promise.all(promises);
    console.log(`✅ Cache warmed with ${keys.length} entries`);
  }

  // Get cache statistics
  async getStats() {
    const info = await this.client.info('stats');
    const keyspace = await this.client.info('keyspace');
    const memory = await this.client.info('memory');
    return {
      info,
      keyspace,
      memory,
      totalKeys: await this.client.dbSize()
    };
  }
}

const createRouter = (client) => {
  const router = express.Router();
  const cache = new CacheManager(client);

  router.post('/invalidate/pattern', express.json(), async (req, res) => {
    const { pattern } = req.body;
    if (!pattern) {
      return res.status(400).json({ error: 'Pattern is required' });
    }
    const count = await cache.invalidatePattern(pattern);
    res.json({ invalidated: count, pattern });
  });

  router.post('/invalidate/tag', express.json(), async (req, res) => {
    const { tag } = req.body;
    if (!tag) {
      return res.status(400).json({ error: 'Tag is required' });
    }
    const count = await cache.invalidateByTag(tag);
    res.json({ invalidated: count, tag });
  });

  router.get('/stats', async (req, res) => {
    const stats = await cache.getStats();
    res.json(stats);
  });

  return router;
};

module.exports = { CacheManager, createRouter };
