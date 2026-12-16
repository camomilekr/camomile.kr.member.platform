import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthCryptoService } from './auth-crypto.service';

const settings = {
  JWT_SECRET: 'unit-test-independent-secret-at-least-32-bytes',
};
const create = (config = settings) =>
  new AuthCryptoService(new ConfigService(config), new JwtService());

describe('User cryptography', () => {
  it('requires an independent JWT secret of at least 32 bytes', () => {
    expect(() => create({ ...settings, JWT_SECRET: 'short' })).toThrow(
      'JWT_SECRET must be at least 32 bytes',
    );
  });
  it('uses salted Argon2id PHC strings and preserves exact input', async () => {
    const crypto = create();
    const password = ' Example Password 한글 ';
    const first = await crypto.hash(password);
    expect(first).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    const second = await crypto.hash(password);
    const [, , , , salt, digest] = first.split('$');
    expect(second.split('$')[4]).not.toBe(salt);
    expect(Buffer.from(digest, 'base64')).toHaveLength(32);
    expect(await crypto.matches(password, first)).toBe(true);
    expect(await crypto.matches(password.trim(), first)).toBe(false);
    expect(await crypto.matches(password.toLowerCase(), first)).toBe(false);
    expect(await crypto.matches(password, 'legacy')).toBe(false);
  });
  it('separates token types and produces distinct tokens even within the same second', async () => {
    const crypto = create();
    const access = await crypto.issue(1, 'access');
    expect(await crypto.verify(access, 'access')).toBe(1);
    expect(await crypto.issue(1, 'access')).not.toBe(access);
    await expect(crypto.verify(access, 'refresh')).rejects.toThrow();
    await expect(crypto.verify(access + 'invalid', 'access')).rejects.toThrow();
  });
});
