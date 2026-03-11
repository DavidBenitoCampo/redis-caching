const express = require('express');

const createRouter = (redisClient, db) => {
  const router = express.Router();

  // Write to PostgreSQL
  const writeToDatabase = async (userId, data) => {
    console.log(`💾 Writing user ${userId} to PostgreSQL...`);
    const { rows } = await db.query(
      `INSERT INTO users (id, name, email, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         email = EXCLUDED.email,
         updated_at = NOW()
       RETURNING *`,
      [userId, data.name, data.email]
    );
    return rows[0];
  };

  // Write-through cache implementation
  const updateUserWithCache = async (userId, updates) => {
    const cacheKey = `user:${userId}`;
    const TTL = 300;

    try {
      const savedData = await writeToDatabase(userId, updates);
      await redisClient.setEx(cacheKey, TTL, JSON.stringify(savedData));
      console.log(`✅ Cache updated for user ${userId}`);
      return savedData;
    } catch (error) {
      console.error('Write-through error:', error);
      await redisClient.del(cacheKey);
      throw error;
    }
  };

  router.put('/users/:id', express.json(), async (req, res) => {
    try {
      if (!req.body.name || !req.body.email) {
        return res.status(400).json({ error: 'name and email are required' });
      }
      const userData = await updateUserWithCache(req.params.id, req.body);
      res.json({ success: true, data: userData });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  return router;
};

module.exports = { createRouter };
