const express = require('express');

class AdvancedCache {
  constructor(redisClient) {
    this.client = redisClient;
  }

  async cacheUserProfile(userId, profile) {
    const key = `user:${userId}:profile`;
    await this.client.hSet(key, profile);
    await this.client.expire(key, 3600);
    console.log(`✅ Cached profile for user ${userId}`);
  }

  async getUserProfile(userId) {
    const key = `user:${userId}:profile`;
    return await this.client.hGetAll(key);
  }

  async addToRecentViews(userId, productId) {
    const key = `user:${userId}:recent`;
    await this.client.lPush(key, productId);
    await this.client.lTrim(key, 0, 9);
    await this.client.expire(key, 86400);
  }

  async getRecentViews(userId, limit = 10) {
    const key = `user:${userId}:recent`;
    return await this.client.lRange(key, 0, limit - 1);
  }

  async addToFavorites(userId, productId) {
    const key = `user:${userId}:favorites`;
    await this.client.sAdd(key, productId);
    await this.client.expire(key, 86400);
  }

  async getFavorites(userId) {
    const key = `user:${userId}:favorites`;
    return await this.client.sMembers(key);
  }

  async isFavorite(userId, productId) {
    const key = `user:${userId}:favorites`;
    return await this.client.sIsMember(key, productId);
  }

  async updateScore(gameId, userId, score) {
    const key = `game:${gameId}:leaderboard`;
    await this.client.zAdd(key, { score, value: userId });
    await this.client.expire(key, 86400);
  }

  async getTopPlayers(gameId, count = 10) {
    const key = `game:${gameId}:leaderboard`;
    return await this.client.zRangeWithScores(key, 0, count - 1, { REV: true });
  }

  async getUserRank(gameId, userId) {
    const key = `game:${gameId}:leaderboard`;
    return await this.client.zRevRank(key, userId);
  }

  async checkRateLimit(userId, maxRequests, windowSeconds) {
    const key = `ratelimit:${userId}`;
    const current = await this.client.incr(key);
    if (current === 1) {
      await this.client.expire(key, windowSeconds);
    }
    return {
      allowed: current <= maxRequests,
      current,
      limit: maxRequests,
      remaining: Math.max(0, maxRequests - current)
    };
  }

  async createSession(sessionId, userData, ttl = 3600) {
    const key = `session:${sessionId}`;
    await this.client.setEx(key, ttl, JSON.stringify(userData));
    return sessionId;
  }

  async getSession(sessionId) {
    const key = `session:${sessionId}`;
    const data = await this.client.get(key);
    return data ? JSON.parse(data) : null;
  }

  async extendSession(sessionId, additionalSeconds) {
    const key = `session:${sessionId}`;
    await this.client.expire(key, additionalSeconds);
  }
}

const createRouter = (client) => {
  const router = express.Router();
  const cache = new AdvancedCache(client);

  router.post('/leaderboard/:gameId', express.json(), async (req, res) => {
    const { userId, score } = req.body;
    if (!userId || score === undefined) {
      return res.status(400).json({ error: 'userId and score are required' });
    }
    await cache.updateScore(req.params.gameId, userId, score);
    res.json({ success: true, gameId: req.params.gameId, userId, score });
  });

  router.get('/leaderboard/:gameId', async (req, res) => {
    const count = parseInt(req.query.top) || 10;
    const players = await cache.getTopPlayers(req.params.gameId, count);
    res.json({ gameId: req.params.gameId, leaderboard: players });
  });

  router.get('/ratelimit/check/:userId', async (req, res) => {
    const maxRequests = parseInt(req.query.max) || 10;
    const window = parseInt(req.query.window) || 60;
    const result = await cache.checkRateLimit(req.params.userId, maxRequests, window);
    res.status(result.allowed ? 200 : 429).json(result);
  });

  return router;
};

module.exports = { AdvancedCache, createRouter };
