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

  it('issues distinct 15 minute tokens bounded by session expiry', async () => {
    const crypto = create();
    const session = {
      userId: 1,
      sessionHash: 'a'.repeat(64),
      expiresAt: Date.now() + 3600000,
    };
    const { accessToken } = await crypto.issue(session);
    const claims = await crypto.verify(accessToken);
    expect(claims).toMatchObject({
      userId: 1,
      type: 'access',
      sessionHash: session.sessionHash,
      iss: 'member-platform',
      aud: 'member-platform',
    });
    expect(claims.exp - new JwtService().decode(accessToken).iat).toBe(900);
    expect((await crypto.issue(session)).accessToken).not.toBe(accessToken);
    await expect(crypto.verify(accessToken + 'invalid')).rejects.toThrow();
    const expiresAt = Math.floor(Date.now() / 1000) * 1000 + 5000;
    const short = await crypto.issue({ ...session, expiresAt });
    expect(short.accessTokenExpiresAt.getTime()).toBe(expiresAt);
    await expect(
      crypto.issue({ ...session, expiresAt: Date.now() }),
    ).rejects.toThrow();
  });
  it.each([
    { type: 'refresh' },
    { iss: 'wrong' },
    { aud: 'wrong' },
    { sessionHash: 'bad' },
    { userId: 0 },
    { exp: 1 },
  ])('rejects invalid claims %j', async (overrides) => {
    const payload = new JwtService().sign(
      {
        type: 'access',
        iss: 'member-platform',
        aud: 'member-platform',
        sessionHash: 'b'.repeat(64),
        userId: 1,
        exp: Math.floor(Date.now() / 1000) + 300,
        ...overrides,
      },
      { secret: settings.JWT_SECRET },
    );
    await expect(create().verify(payload)).rejects.toThrow();
  });
});
