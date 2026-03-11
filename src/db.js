const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.POSTGRES_HOST || 'localhost',
  port: parseInt(process.env.POSTGRES_PORT) || 5432,
  user: process.env.POSTGRES_USER || 'cachelab',
  password: process.env.POSTGRES_PASSWORD || 'cachelab',
  database: process.env.POSTGRES_DB || 'cachelab',
  max: 10
});

pool.on('error', (err) => console.error('❗ PostgreSQL pool error:', err));

module.exports = pool;
