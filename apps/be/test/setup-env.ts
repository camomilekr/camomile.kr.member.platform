// E2E tests replace DataSource and never connect to the developer's database.
process.env.DB_CONNECTION_STRING = 'postgresql://test:test@127.0.0.1:5432/test';
process.env.DB_SSL = 'false';
process.env.DB_POOL_SIZE = '1';
delete process.env.DB_SSL_CA_PATH;
delete process.env.LOGIN_MAX_FAILED_ATTEMPTS;

process.env.JWT_SECRET = 'test-only-jwt-secret-at-least-32-bytes';
// ConfigModule snapshots the environment while importing AppModule.
process.env.REDIS_URL =
  process.env.AUTH_TEST_REDIS_URL ?? 'redis://127.0.0.1:6379';
process.env.SESSION_SECRET = 'test-only-session-secret-at-least-32-bytes';
process.env.TRUST_PROXY_HOPS = '0';
process.env.APP_ORIGIN = 'http://127.0.0.1:5173';
process.env.CORS_ALLOWED_ORIGINS = '';
for (const key of Object.keys(process.env))
  if (key.startsWith('RATE_')) delete process.env[key];
process.env.VERIFICATION_SECRET =
  'test-only-verification-secret-at-least-32-bytes';
process.env.OPS_API_ENABLED = 'false';
delete process.env.OPS_API_KEY;
