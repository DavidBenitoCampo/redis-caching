CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO users (name, email) VALUES
  ('Alice Johnson', 'alice@example.com'),
  ('Bob Smith', 'bob@example.com'),
  ('Charlie Brown', 'charlie@example.com'),
  ('Diana Prince', 'diana@example.com'),
  ('Edward Norton', 'edward@example.com'),
  ('Fiona Apple', 'fiona@example.com'),
  ('George Lucas', 'george@example.com'),
  ('Hannah Montana', 'hannah@example.com'),
  ('Ivan Drago', 'ivan@example.com'),
  ('Julia Roberts', 'julia@example.com')
ON CONFLICT (email) DO NOTHING;
