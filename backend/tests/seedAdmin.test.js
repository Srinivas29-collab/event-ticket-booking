import { describe, it, expect, afterEach } from 'vitest';
import bcrypt from 'bcryptjs';
import { createTestDb } from './helpers.js';
import { seedAdmin } from '../src/db/seedAdmin.js';

describe('seedAdmin', () => {
  let ctx;
  afterEach(() => ctx?.cleanup());
  const env = { ADMIN_NAME: 'Root', ADMIN_EMAIL: 'Root@Example.com', ADMIN_PASSWORD: 'a-very-strong-pass-1' };

  it('creates an admin from environment variables with a hashed password', () => {
    ctx = createTestDb();
    const result = seedAdmin(ctx.db, env, { bcryptRounds: 4 });
    expect(result).toEqual({ created: true, email: 'root@example.com' });
    const row = ctx.db.prepare('SELECT * FROM users').get();
    expect(row.role).toBe('admin');
    expect(row.password_hash).not.toBe(env.ADMIN_PASSWORD);
    expect(bcrypt.compareSync(env.ADMIN_PASSWORD, row.password_hash)).toBe(true);
  });

  it('is idempotent: does not create a duplicate or overwrite an existing user', () => {
    ctx = createTestDb();
    seedAdmin(ctx.db, env, { bcryptRounds: 4 });
    const again = seedAdmin(ctx.db, { ...env, ADMIN_PASSWORD: 'another-strong-pass-2' }, { bcryptRounds: 4 });
    expect(again.created).toBe(false);
    expect(ctx.db.prepare('SELECT COUNT(*) c FROM users').get().c).toBe(1);
    const row = ctx.db.prepare('SELECT password_hash FROM users').get();
    expect(bcrypt.compareSync(env.ADMIN_PASSWORD, row.password_hash)).toBe(true);
  });

  it.each([
    ['missing email', { ADMIN_EMAIL: undefined }],
    ['missing password', { ADMIN_PASSWORD: undefined }],
    ['weak password', { ADMIN_PASSWORD: 'short' }],
    ['invalid email', { ADMIN_EMAIL: 'nope' }],
  ])('refuses to seed with %s', (_l, override) => {
    ctx = createTestDb();
    expect(() => seedAdmin(ctx.db, { ...env, ...override }, { bcryptRounds: 4 })).toThrow();
    expect(ctx.db.prepare('SELECT COUNT(*) c FROM users').get().c).toBe(0);
  });
});
