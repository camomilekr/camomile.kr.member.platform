import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import { AuthCryptoService } from './auth-crypto.service';

const settings = {
  ENCRYPTION_KEY: '12'.repeat(32),
  JWT_SECRET: 'unit-test-independent-secret-at-least-32-bytes',
};
const create = (config = settings) =>
  new AuthCryptoService(new ConfigService(config), new JwtService());

describe('User cryptography', () => {
  it.each(['', 'short', 'g'.repeat(64)])(
    'rejects invalid encryption keys %p',
    (ENCRYPTION_KEY) => {
      expect(() => create({ ...settings, ENCRYPTION_KEY })).toThrow(
        'ENCRYPTION_KEY must be 64 hexadecimal characters',
      );
    },
  );
  it('requires an independent JWT secret of at least 32 bytes', () => {
    expect(() => create({ ...settings, JWT_SECRET: 'short' })).toThrow(
      'JWT_SECRET must be at least 32 bytes',
    );
  });
  it('uses random IVs and compares the decrypted SHA256 hash in constant time', () => {
    const crypto = create();
    const password = createHash('sha256').update('12345').digest('hex');
    const first = crypto.encrypt(password);
    expect(crypto.encrypt(password)).not.toBe(first);
    expect(crypto.matches(password, first)).toBe(true);
    expect(crypto.matches(password.toUpperCase(), first)).toBe(true);
    expect(crypto.matches('0'.repeat(64), first)).toBe(false);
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
