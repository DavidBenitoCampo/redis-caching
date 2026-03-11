const express = require('express');

const createRouter = (redisClient, db) => {
  const router = express.Router();

  // Fetch user from PostgreSQL
  const fetchFromDatabase = async (userId) => {
    console.log(`⏳ Fetching user ${userId} from PostgreSQL...`);
    const { rows } = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (rows.length === 0) return null;
    return { ...rows[0], source: 'database' };
  };

  // Cache-aside implementation
  const getUserWithCache = async (userId) => {
    const cacheKey = `user:${userId}`;
    const TTL = 300;

    try {
      const cached = await redisClient.get(cacheKey);

      if (cached) {
        console.log(`✅ Cache HIT for user ${userId}`);
        const data = JSON.parse(cached);
        data.source = 'cache';
        return data;
      }

      console.log(`❌ Cache MISS for user ${userId}`);
      const userData = await fetchFromDatabase(userId);
      if (!userData) return null;

      await redisClient.setEx(cacheKey, TTL, JSON.stringify(userData));
      return userData;
    } catch (error) {
      console.error('Cache error:', error);
      return await fetchFromDatabase(userId);
    }
  };

  router.get('/users/:id', async (req, res) => {
    const startTime = Date.now();
    const userData = await getUserWithCache(req.params.id);
    const duration = Date.now() - startTime;

    if (!userData) {
      return res.status(404).json({ error: 'User not found', responseTime: `${duration}ms` });
    }

    res.json({ ...userData, responseTime: `${duration}ms` });
  });

  // List all users
  router.get('/users', async (req, res) => {
    const { rows } = await db.query('SELECT id, name, email FROM users ORDER BY id');
    res.json(rows);
  });

  // Clear cache endpoint
  router.delete('/cache/users/:id', async (req, res) => {
    await redisClient.del(`user:${req.params.id}`);
    res.json({ message: 'Cache cleared', userId: req.params.id });
  });

  return router;
};

module.exports = { createRouter };
