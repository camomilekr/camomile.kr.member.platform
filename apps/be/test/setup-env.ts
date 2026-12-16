// E2E tests replace DataSource and never connect to the developer's database.
process.env.DB_CONNECTION_STRING = 'postgresql://test:test@127.0.0.1:5432/test';
process.env.DB_SSL = 'false';
process.env.DB_POOL_SIZE = '1';
delete process.env.DB_SSL_CA_PATH;

process.env.JWT_SECRET = 'test-only-jwt-secret-at-least-32-bytes';
// ConfigModule snapshots the environment while importing AppModule.
process.env.REDIS_URL =
  process.env.AUTH_TEST_REDIS_URL ?? 'redis://127.0.0.1:6379';
process.env.SESSION_SECRET = 'test-only-session-secret-at-least-32-bytes';
process.env.TRUST_PROXY_HOPS = '0';
