import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createTestApp, bearer, TEST_CONFIG } from './appHelpers.js';
import { authenticate, requireAdmin } from '../src/middleware/auth.js';

describe('Authentication API', () => {
  let t;
  beforeEach(() => { t = createTestApp(); });
  afterEach(() => t.cleanup());

  const valid = { name: 'Asha', email: 'asha@example.com', password: 'Password123!' };

  describe('POST /api/auth/register', () => {
    it('creates a normal user and never returns the password hash', async () => {
      const res = await t.api.post('/api/auth/register').send(valid);
      expect(res.status).toBe(201);
      expect(res.body.user).toMatchObject({ name: 'Asha', email: 'asha@example.com', role: 'user' });
      expect(res.body.user.password).toBeUndefined();
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('$2');
    });

    it('ignores a client-supplied role so public registration cannot create admins', async () => {
      const res = await t.api.post('/api/auth/register').send({ ...valid, role: 'admin' });
      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe('user');
      const row = t.db.prepare('SELECT role FROM users WHERE email = ?').get(valid.email);
      expect(row.role).toBe('user');
    });

    it('stores a bcrypt hash, not the plain-text password', async () => {
      await t.api.post('/api/auth/register').send(valid);
      const row = t.db.prepare('SELECT password_hash FROM users WHERE email = ?').get(valid.email);
      expect(row.password_hash).not.toBe(valid.password);
      expect(row.password_hash).toMatch(/^\$2[aby]\$/);
    });

    it('rejects a duplicate email (case-insensitive) with 409', async () => {
      await t.api.post('/api/auth/register').send(valid);
      const res = await t.api.post('/api/auth/register').send({ ...valid, email: 'ASHA@example.com' });
      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/already/i);
    });

    it.each([
      ['missing name', { email: 'a@b.com', password: 'Password123!' }],
      ['missing email', { name: 'A', password: 'Password123!' }],
      ['invalid email', { name: 'A', email: 'not-an-email', password: 'Password123!' }],
      ['missing password', { name: 'A', email: 'a@b.com' }],
      ['short password', { name: 'A', email: 'a@b.com', password: 'short' }],
      ['non-string password', { name: 'A', email: 'a@b.com', password: 12345678 }],
    ])('returns 400 for %s', async (_label, body) => {
      const res = await t.api.post('/api/auth/register').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error).toBeTruthy();
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => { await t.api.post('/api/auth/register').send(valid); });

    it('returns a JWT and user for valid credentials', async () => {
      const res = await t.api.post('/api/auth/login').send({ email: valid.email, password: valid.password });
      expect(res.status).toBe(200);
      const payload = jwt.verify(res.body.token, TEST_CONFIG.jwtSecret);
      expect(payload.role).toBe('user');
      expect(res.body.user.email).toBe(valid.email);
    });

    it('rejects a wrong password with 401', async () => {
      const res = await t.api.post('/api/auth/login').send({ email: valid.email, password: 'WrongPass1!' });
      expect(res.status).toBe(401);
      expect(res.body.error).toMatch(/invalid credentials/i);
    });

    it('rejects an unknown email with the same 401 message (no user enumeration)', async () => {
      const res = await t.api.post('/api/auth/login').send({ email: 'nobody@example.com', password: 'Password123!' });
      expect(res.status).toBe(401);
      expect(res.body.error).toMatch(/invalid credentials/i);
    });

    it('returns 400 when fields are missing', async () => {
      const res = await t.api.post('/api/auth/login').send({ email: valid.email });
      expect(res.status).toBe(400);
    });
  });

  describe('JWT authentication (GET /api/auth/me)', () => {
    it('rejects requests without a token', async () => {
      const res = await t.api.get('/api/auth/me');
      expect(res.status).toBe(401);
    });

    it('rejects a malformed token', async () => {
      const res = await t.api.get('/api/auth/me').set(bearer('not.a.jwt'));
      expect(res.status).toBe(401);
    });

    it('rejects a token signed with a different secret', async () => {
      const forged = jwt.sign({ sub: 1, role: 'admin' }, 'other-secret');
      const res = await t.api.get('/api/auth/me').set(bearer(forged));
      expect(res.status).toBe(401);
    });

    it('rejects an expired token', async () => {
      const u = await t.registerUser();
      const expired = jwt.sign({ sub: u.id, role: 'user' }, TEST_CONFIG.jwtSecret, { expiresIn: -10 });
      const res = await t.api.get('/api/auth/me').set(bearer(expired));
      expect(res.status).toBe(401);
    });

    it('rejects a valid token whose user no longer exists', async () => {
      const u = await t.registerUser();
      t.db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
      const res = await t.api.get('/api/auth/me').set(bearer(u.token));
      expect(res.status).toBe(401);
    });

    it('returns the current user for a valid token', async () => {
      const u = await t.registerUser({ email: 'me@example.com' });
      const res = await t.api.get('/api/auth/me').set(bearer(u.token));
      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe('me@example.com');
    });
  });

  describe('role-based authorization middleware', () => {
    function appWithAdminRoute() {
      const app = express();
      app.get('/admin-only', authenticate(t.db, TEST_CONFIG), requireAdmin, (_req, res) => res.json({ ok: true }));
      return request(app);
    }

    it('forbids normal users with 403', async () => {
      const u = await t.registerUser();
      const res = await appWithAdminRoute().get('/admin-only').set(bearer(u.token));
      expect(res.status).toBe(403);
    });

    it('allows admins', async () => {
      const a = await t.createAdmin();
      const res = await appWithAdminRoute().get('/admin-only').set(bearer(a.token));
      expect(res.status).toBe(200);
    });

    it('returns 401 (not 403) when unauthenticated', async () => {
      const res = await appWithAdminRoute().get('/admin-only');
      expect(res.status).toBe(401);
    });
  });
});
