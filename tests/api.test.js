const http = require('http');

const BASE_URL = process.env.TEST_URL || 'http://localhost:3000';

// Helper to make HTTP requests
const request = (method, path, body = null) => {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
};

describe('Health Check', () => {
  test('GET /health returns healthy status with Redis and Postgres', async () => {
    const res = await request('GET', '/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
    expect(res.body.redis).toBe('connected');
    expect(res.body.postgres).toBe('connected');
    expect(res.body.uptime).toBeGreaterThan(0);
  });
});

describe('Cache-Aside Pattern', () => {
  test('GET /api/users/1 returns user from database on cache miss', async () => {
    // Clear cache first
    await request('DELETE', '/api/cache/users/1');

    const res = await request('GET', '/api/users/1');
    expect(res.status).toBe(200);
    expect(res.body.source).toBe('database');
    expect(res.body.id).toBe(1);
    expect(res.body.name).toBeTruthy();
    expect(res.body.email).toBeTruthy();
    expect(res.body.responseTime).toBeDefined();
  });

  test('GET /api/users/1 returns cached data on cache hit', async () => {
    const res = await request('GET', '/api/users/1');
    expect(res.status).toBe(200);
    expect(res.body.source).toBe('cache');
  });

  test('GET /api/users/1 cache hit is faster than cache miss', async () => {
    // Clear cache
    await request('DELETE', '/api/cache/users/2');

    // Cache miss
    const miss = await request('GET', '/api/users/2');
    const missTime = parseInt(miss.body.responseTime);

    // Cache hit
    const hit = await request('GET', '/api/users/2');
    const hitTime = parseInt(hit.body.responseTime);

    expect(hitTime).toBeLessThan(missTime);
  });

  test('GET /api/users/99999 returns 404 for non-existent user', async () => {
    const res = await request('GET', '/api/users/99999');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('User not found');
  });

  test('GET /api/users lists all users', async () => {
    const res = await request('GET', '/api/users');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(1);
    expect(res.body[0]).toHaveProperty('id');
    expect(res.body[0]).toHaveProperty('name');
    expect(res.body[0]).toHaveProperty('email');
  });
});

describe('Write-Through Pattern', () => {
  test('PUT /api/users/:id creates/updates user in DB and cache', async () => {
    const res = await request('PUT', '/api/users/100', {
      name: 'Test User',
      email: 'test@example.com'
    });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.name).toBe('Test User');

    // Verify it's now cached
    const cached = await request('GET', '/api/users/100');
    expect(cached.status).toBe(200);
    expect(cached.body.source).toBe('cache');
    expect(cached.body.name).toBe('Test User');
  });

  test('PUT /api/users/:id returns 400 without required fields', async () => {
    const res = await request('PUT', '/api/users/100', { name: 'Only Name' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });
});

describe('Cache Invalidation', () => {
  test('DELETE /api/cache/users/:id clears cache for a user', async () => {
    // Prime the cache
    await request('GET', '/api/users/1');

    // Clear it
    const res = await request('DELETE', '/api/cache/users/1');
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Cache cleared');

    // Next fetch should be a miss
    const refetch = await request('GET', '/api/users/1');
    expect(refetch.body.source).toBe('database');
  });

  test('POST /api/cache/invalidate/pattern invalidates matching keys', async () => {
    // Prime some cache
    await request('GET', '/api/users/1');
    await request('GET', '/api/users/2');

    const res = await request('POST', '/api/cache/invalidate/pattern', { pattern: 'user:*' });
    expect(res.status).toBe(200);
    expect(res.body.invalidated).toBeGreaterThanOrEqual(0);
  });

  test('POST /api/cache/invalidate/pattern returns 400 without pattern', async () => {
    const res = await request('POST', '/api/cache/invalidate/pattern', {});
    expect(res.status).toBe(400);
  });

  test('GET /api/cache/stats returns Redis statistics', async () => {
    const res = await request('GET', '/api/cache/stats');
    expect(res.status).toBe(200);
    expect(res.body.totalKeys).toBeDefined();
  });
});

describe('Cache Monitoring', () => {
  test('GET /metrics/cache returns cache report', async () => {
    const res = await request('GET', '/metrics/cache');
    expect(res.status).toBe(200);
    expect(res.body.timestamp).toBeDefined();
    expect(res.body.application).toHaveProperty('hits');
    expect(res.body.application).toHaveProperty('misses');
    expect(res.body.application).toHaveProperty('hitRate');
    expect(res.body.redis).toHaveProperty('usedMemory');
    expect(res.body.redis).toHaveProperty('hitRate');
  });
});

describe('Redis Data Structures', () => {
  test('POST /api/leaderboard/:gameId adds score', async () => {
    const res = await request('POST', '/api/leaderboard/testgame', {
      userId: 'player1',
      score: 500
    });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  test('GET /api/leaderboard/:gameId returns sorted leaderboard', async () => {
    // Add multiple scores
    await request('POST', '/api/leaderboard/testgame', { userId: 'player2', score: 300 });
    await request('POST', '/api/leaderboard/testgame', { userId: 'player3', score: 700 });

    const res = await request('GET', '/api/leaderboard/testgame');
    expect(res.status).toBe(200);
    expect(res.body.leaderboard).toBeDefined();
    expect(res.body.leaderboard.length).toBeGreaterThanOrEqual(2);

    // Verify sorted descending
    const scores = res.body.leaderboard.map(p => p.score);
    for (let i = 1; i < scores.length; i++) {
      expect(scores[i - 1]).toBeGreaterThanOrEqual(scores[i]);
    }
  });

  test('POST /api/leaderboard/:gameId returns 400 without required fields', async () => {
    const res = await request('POST', '/api/leaderboard/testgame', {});
    expect(res.status).toBe(400);
  });

  test('GET /api/ratelimit/check/:userId tracks rate limiting', async () => {
    const res = await request('GET', '/api/ratelimit/check/testuser?max=100&window=60');
    expect(res.status).toBe(200);
    expect(res.body.allowed).toBe(true);
    expect(res.body.remaining).toBeDefined();
    expect(res.body.current).toBeGreaterThanOrEqual(1);
  });
});
