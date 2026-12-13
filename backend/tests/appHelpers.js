import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createTestDb } from './helpers.js';
import { createApp } from '../src/app.js';

export const TEST_CONFIG = {
  jwtSecret: 'test-secret-do-not-use-in-prod',
  jwtExpiresIn: '1h',
  bcryptRounds: 4, // fast hashing for tests only
};

export function createTestApp() {
  const ctx = createTestDb();
  const app = createApp({ db: ctx.db, config: TEST_CONFIG });
  const api = request(app);

  async function registerUser(overrides = {}) {
    const body = {
      name: 'Test User',
      email: `user${Math.random().toString(36).slice(2, 8)}@example.com`,
      password: 'Password123!',
      ...overrides,
    };
    const res = await api.post('/api/auth/register').send(body);
    const login = await api.post('/api/auth/login').send({ email: body.email, password: body.password });
    return { ...body, id: res.body.user?.id, token: login.body.token };
  }

  async function createAdmin(overrides = {}) {
    const email = overrides.email ?? `admin${Math.random().toString(36).slice(2, 8)}@example.com`;
    const password = overrides.password ?? 'AdminPass123!';
    const hash = bcrypt.hashSync(password, 4);
    const info = ctx.db
      .prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')")
      .run('Admin', email, hash);
    const login = await api.post('/api/auth/login').send({ email, password });
    return { id: Number(info.lastInsertRowid), email, password, token: login.body.token };
  }

  return { ...ctx, app, api, registerUser, createAdmin };
}

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });
