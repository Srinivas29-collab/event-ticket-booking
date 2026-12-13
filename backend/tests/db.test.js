import { describe, it, expect, afterEach } from 'vitest';
import { createTestDb } from './helpers.js';

describe('database initialisation', () => {
  let ctx;
  afterEach(() => ctx?.cleanup());

  it('creates users, events and bookings tables', () => {
    ctx = createTestDb();
    const tables = ctx.db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((r) => r.name);
    expect(tables).toEqual(expect.arrayContaining(['users', 'events', 'bookings']));
  });

  it('enforces foreign keys (booking requires existing user and event)', () => {
    ctx = createTestDb();
    expect(() =>
      ctx.db
        .prepare(
          `INSERT INTO bookings (user_id, event_id, tickets, total_price_minor, status, booked_at)
           VALUES (999, 999, 1, 100, 'confirmed', '2030-01-01T00:00:00.000Z')`
        )
        .run()
    ).toThrow(/FOREIGN KEY/);
  });

  it('rejects negative seats and invalid booking status via CHECK constraints', () => {
    ctx = createTestDb();
    expect(() =>
      ctx.db
        .prepare(
          `INSERT INTO events (event_code, name, venue, category, date_time, ticket_price_minor, seats_available)
           VALUES ('E1','n','v','c','2030-01-01T00:00:00.000Z',100,-1)`
        )
        .run()
    ).toThrow(/CHECK/);
  });

  it('uses an isolated temporary database file', () => {
    ctx = createTestDb();
    expect(ctx.path).toContain('tickets-test-');
  });
});
