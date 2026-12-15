// E2E tests replace DataSource and never connect to the developer's database.
process.env.DB_CONNECTION_STRING = 'postgresql://test:test@127.0.0.1:5432/test';
process.env.DB_SSL = 'false';
process.env.DB_POOL_SIZE = '1';
delete process.env.DB_SSL_CA_PATH;

process.env.ENCRYPTION_KEY = '11'.repeat(32);
process.env.JWT_SECRET = 'test-only-jwt-secret-at-least-32-bytes';
