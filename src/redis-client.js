const redis = require('redis');

const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = process.env.REDIS_PORT || 6379;

const client = redis.createClient({
  url: `redis://${REDIS_HOST}:${REDIS_PORT}`
});

client.on('error', (err) => console.error('❗ Redis error:', err));
client.on('connect', () => console.log(`🔗 Redis connected at ${REDIS_HOST}:${REDIS_PORT}`));

module.exports = client;
