import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestApp } from './appHelpers.js';
import { loadConfig } from '../src/config.js';

describe('app-level behaviour', () => {
  let t;
  beforeEach(() => { t = createTestApp(); });
  afterEach(() => t.cleanup());

  it('serves a health check', async () => {
    const res = await t.api.get('/api/health');
    expect(res.status).toBe(200);
  });
  it('returns 404 JSON for unknown routes', async () => {
    const res = await t.api.get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toBeTruthy();
  });
  it('returns 400 for malformed JSON bodies', async () => {
    const res = await t.api.post('/api/auth/login').set('Content-Type', 'application/json').send('{bad json');
    expect(res.status).toBe(400);
  });
  it('returns 413 for oversized bodies', async () => {
    const res = await t.api.post('/api/auth/login').send({ email: 'a@b.com', password: 'x'.repeat(20000) });
    expect(res.status).toBe(413);
  });
});

describe('loadConfig', () => {
  it('requires JWT_SECRET in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/JWT_SECRET/);
  });
  it('reads values from the environment', () => {
    const c = loadConfig({ JWT_SECRET: 's', PORT: '5000', DB_PATH: './x.db' });
    expect(c).toMatchObject({ jwtSecret: 's', port: 5000, dbPath: './x.db' });
  });
});
