import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { createTokens } from '../src/auth/tokens.js';
import { loadConfig } from '../src/config.js';

const secret = 'unit-test-secret-'.repeat(3);

describe('passwords', () => {
  it('verifies only the right password, with a fresh salt each time', async () => {
    const [first, second] = await Promise.all([hashPassword('googly'), hashPassword('googly')]);
    expect(first).not.toBe(second);
    expect(await verifyPassword('googly', first)).toBe(true);
    expect(await verifyPassword('doosra', first)).toBe(false);
  });
});

describe('tokens', () => {
  const tokens = createTokens(secret);

  it('round-trips the user id', async () => {
    expect(await tokens.verify(await tokens.sign('user-1'))).toBe('user-1');
  });

  it('rejects a token signed with another secret', async () => {
    expect(await tokens.verify(await createTokens('another-secret-'.repeat(3)).sign('user-1'))).toBeNull();
  });

  it('rejects an expired token', async () => {
    const expired = await new SignJWT()
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setIssuer('krikbuzz-live')
      .setExpirationTime(1)
      .sign(new TextEncoder().encode(secret));
    expect(await tokens.verify(expired)).toBeNull();
  });
});

describe('configuration', () => {
  const base = { DATABASE_URL: 'postgres://x', JWT_SECRET: secret };

  it('refuses a short signing secret', () => {
    expect(() => loadConfig({ ...base, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('needs the admin email and password together', () => {
    expect(() => loadConfig({ ...base, ADMIN_EMAIL: 'a@example.com' })).toThrow(/together/);
    expect(loadConfig({ ...base, ADMIN_EMAIL: '' }).ADMIN_EMAIL).toBeUndefined();
  });
});
