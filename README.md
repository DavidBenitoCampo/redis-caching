# 🚀 Redis Caching Lab

A hands-on project exploring **real-world Redis caching patterns** with Node.js, Express, PostgreSQL, and Docker. Includes a **real-time monitoring dashboard**, automated tests, and five distinct caching strategies — all containerized and ready to run with a single command.

## 📋 Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Getting Started](#getting-started)
- [Dashboard](#dashboard)
- [Caching Patterns](#caching-patterns)
- [API Reference](#api-reference)
- [Running Tests](#running-tests)
- [Project Structure](#project-structure)
- [Tech Stack](#tech-stack)

## Overview

This project demonstrates five essential Redis caching patterns, each implemented as its own module with real API endpoints. A PostgreSQL database provides real data, making the performance difference between cache hits and misses immediately visible.

## Architecture

```
┌──────────────┐     ┌──────────────┐     ┌──────────────────┐
│   Client     │────▶│  Express App │────▶│  Redis (Cache)   │
│  (Browser)   │◀────│  :3000       │◀────│  :6379           │
└──────────────┘     └──────┬───────┘     └──────────────────┘
                            │
                     ┌──────▼───────┐     ┌──────────────────┐
                     │  PostgreSQL  │     │ Redis Commander  │
                     │  :5432       │     │  (GUI) :8081     │
                     └──────────────┘     └──────────────────┘
```

All services include Docker **healthchecks** — the app waits for healthy Redis and PostgreSQL before starting.

## Getting Started

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) & [Docker Compose](https://docs.docker.com/compose/install/)

### Run the Project

```bash
# Clone the repository
git clone https://github.com/your-username/redis-caching.git
cd redis-caching

# Start all services
docker compose up --build
```

Once running:

| Service           | URL                          | Description                |
|-------------------|------------------------------|----------------------------|
| Dashboard         | http://localhost:3000         | Real-time monitoring UI    |
| Redis Commander   | http://localhost:8081         | Redis key browser          |
| Prometheus        | http://localhost:9090         | Time-series metrics store  |
| Grafana           | http://localhost:3001         | Metrics dashboard (admin/admin) |
| Health Check      | http://localhost:3000/health  | Service health status      |
| Prometheus Export | http://localhost:3000/metrics | Prometheus scrape endpoint |
| Cache Metrics     | http://localhost:3000/metrics/cache | Cache report (JSON)  |
| Request Logs      | http://localhost:3000/metrics/requests | Recent requests (JSON) |

### Stop the Project

```bash
docker compose down

# To also remove persisted data (Redis + PostgreSQL):
docker compose down -v
```

## Dashboard

A dark-themed, real-time monitoring dashboard at `http://localhost:3000`. Auto-refreshes every 3 seconds.

**Panels:**
- **Service Health** — Redis & PostgreSQL connection status + uptime
- **Cache Hit Rate** — Color-coded percentage with hit/miss/error counts
- **Redis Memory** — Usage bar against the 256 MB limit
- **Total Keys & Connected Clients** — Live Redis stats
- **Recommendations** — Auto-generated optimization tips
- **Request Log** — Live table with color-coded methods, statuses, cache results, and response times

## Caching Patterns

### 1. Cache-Aside (Lazy Loading)

**File:** `src/cache-aside.js`

The application checks the cache first; on a miss, it queries PostgreSQL and stores the result in Redis with a 5-minute TTL.

**Try it:**
```bash
# First request — cache MISS (queries PostgreSQL)
curl http://localhost:3000/api/users/1

# Second request — cache HIT (instant from Redis)
curl http://localhost:3000/api/users/1

# Clear cache for a specific user
curl -X DELETE http://localhost:3000/api/cache/users/1
```

---

### 2. Write-Through

**File:** `src/write-through.js`

Data is written to PostgreSQL and Redis simultaneously via an upsert (`INSERT ... ON CONFLICT UPDATE`), ensuring the cache is always consistent after writes.

```bash
curl -X PUT http://localhost:3000/api/users/1 \
  -H "Content-Type: application/json" \
  -d '{"name":"Updated User","email":"updated@example.com"}'
```

---

### 3. Cache Invalidation

**File:** `src/cache-invalidation.js`

A `CacheManager` class with five invalidation strategies:

| Strategy                | Description                                              |
|-------------------------|----------------------------------------------------------|
| **TTL-based**           | Keys expire automatically after a defined duration       |
| **Pattern-based**       | Invalidate all keys matching a glob pattern              |
| **Tag-based**           | Group keys by tags and invalidate all keys for a tag     |
| **Version-based**       | Store versioned keys, auto-clean old versions on update  |
| **Cache Warming**       | Pre-populate the cache with frequently accessed data     |

---

### 4. Cache Monitoring

**File:** `src/cache-monitor.js`

Tracks cache performance with Express middleware and provides a JSON report at `/metrics/cache` with auto-generated recommendations.

---

### 5. Advanced Redis Structures

**File:** `src/redis-structures.js`

Demonstrates Redis data structures beyond simple key-value with live API endpoints:

| Structure      | Use Case                  | Endpoint                             |
|----------------|---------------------------|--------------------------------------|
| **Sorted Set** | Leaderboards / rankings   | `POST/GET /api/leaderboard/:gameId`  |
| **String**     | Rate limiting             | `GET /api/ratelimit/check/:userId`   |
| **Hash**       | User profiles             | Programmatic API                     |
| **List**       | Recent views (capped)     | Programmatic API                     |
| **Set**        | Favorites (unique items)  | Programmatic API                     |

## API Reference

| Method   | Endpoint                             | Description                        |
|----------|--------------------------------------|------------------------------------|
| `GET`    | `/health`                            | Service health (Redis + PostgreSQL)|
| `GET`    | `/api/users`                         | List all users from PostgreSQL     |
| `GET`    | `/api/users/:id`                     | Get user (cache-aside pattern)     |
| `PUT`    | `/api/users/:id`                     | Update user (write-through)        |
| `DELETE` | `/api/cache/users/:id`               | Clear cache for a user             |
| `POST`   | `/api/cache/invalidate/pattern`      | Invalidate keys by glob pattern    |
| `POST`   | `/api/cache/invalidate/tag`          | Invalidate keys by tag             |
| `GET`    | `/api/cache/stats`                   | Raw Redis statistics               |
| `POST`   | `/api/leaderboard/:gameId`           | Add a score to a leaderboard       |
| `GET`    | `/api/leaderboard/:gameId`           | Get top players                    |
| `GET`    | `/api/ratelimit/check/:userId`       | Check rate limit for a user        |
| `GET`    | `/metrics/cache`                     | Cache performance report           |
| `GET`    | `/metrics/requests`                  | Recent request log                 |

## Running Tests

The project includes **17 integration tests** covering all API endpoints:

```bash
# Make sure Docker services are running first
docker compose up --build -d

# Install dev dependencies locally
npm install

# Run tests
npm test
```

Tests verify: health check, cache-aside (miss → hit), write-through, cache invalidation, monitoring, leaderboard, and rate limiting.

## Project Structure

```
redis-caching/
├── docker-compose.yml        # Multi-container orchestration (4 services)
├── Dockerfile                # Node.js app container
├── package.json              # Dependencies & scripts
├── db/
│   └── init.sql              # PostgreSQL seed data (10 users)
├── public/
│   └── index.html            # Real-time monitoring dashboard
├── src/
│   ├── app.js                # Unified Express server entry point
│   ├── redis-client.js       # Shared Redis connection (singleton)
│   ├── db.js                 # Shared PostgreSQL connection pool
│   ├── request-logger.js     # Request logging middleware
│   ├── cache-aside.js        # Cache-aside pattern routes
│   ├── write-through.js      # Write-through pattern routes
│   ├── cache-invalidation.js # Invalidation strategies + routes
│   ├── cache-monitor.js      # Monitoring middleware + metrics
│   └── redis-structures.js   # Advanced data structure routes
└── tests/
    └── api.test.js           # Integration tests (17 tests)
```

## Tech Stack

| Technology                                                           | Purpose                      |
|----------------------------------------------------------------------|------------------------------|
| [Node.js](https://nodejs.org/) + [Express](https://expressjs.com/)   | Application server           |
| [PostgreSQL](https://www.postgresql.org/)                            | Persistent database          |
| [Redis](https://redis.io/)                                           | In-memory cache              |
| [Redis Commander](https://github.com/joeferner/redis-commander)      | Redis GUI for inspection     |
| [Prometheus](https://prometheus.io/)                                  | Metrics scraping/storage     |
| [Grafana](https://grafana.com/)                                       | Visualization dashboards     |
| [Jest](https://jestjs.io/)                                           | Automated testing            |
| [Docker](https://www.docker.com/) + Docker Compose                   | Containerized environments   |

## Redis Configuration

The Redis instance is configured via `docker-compose.yml` with:

- `--appendonly yes` — persistence via Append-Only File (AOF)
- `--maxmemory 256mb` — memory cap
- `--maxmemory-policy allkeys-lru` — evicts least recently used keys when memory is full

---

**Happy caching!** 🎯 Open the [Dashboard](http://localhost:3000) to monitor performance in real time, or explore your cached keys in [Redis Commander](http://localhost:8081).
