import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestApp, bearer, insertEvent, futureIso, pastIso } from './appHelpers.js';

describe('Events API', () => {
  let t, admin, user;
  beforeEach(async () => {
    t = createTestApp();
    admin = await t.createAdmin();
    user = await t.registerUser();
  });
  afterEach(() => t.cleanup());

  const payload = (o = {}) => ({
    eventCode: 'CONF-2030', name: 'Tech Conf', venue: 'Main Hall', category: 'Tech',
    dateTime: futureIso(10), ticketPrice: 49.99, seatsAvailable: 200, ...o,
  });
  const create = (body, token = admin.token) => t.api.post('/api/events').set(bearer(token)).send(body);

  describe('authentication', () => {
    it.each([
      ['get', '/api/events'], ['get', '/api/events/search'], ['post', '/api/events'],
      ['put', '/api/events/1'], ['delete', '/api/events/1'],
    ])('%s %s requires a token', async (method, url) => {
      const res = await t.api[method](url);
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/events', () => {
    it('lets an admin create an event and returns decimal + minor-unit prices', async () => {
      const res = await create(payload());
      expect(res.status).toBe(201);
      expect(res.body.event).toMatchObject({
        eventCode: 'CONF-2030', name: 'Tech Conf', venue: 'Main Hall', category: 'Tech',
        ticketPrice: 49.99, ticketPriceMinor: 4999, seatsAvailable: 200,
      });
      expect(res.body.event.id).toBeTypeOf('number');
      const row = t.db.prepare('SELECT ticket_price_minor FROM events').get();
      expect(row.ticket_price_minor).toBe(4999); // stored as integer minor units
    });

    it('stores 19.99 * 100 style prices without floating point drift', async () => {
      const res = await create(payload({ ticketPrice: 19.99 }));
      expect(res.body.event.ticketPriceMinor).toBe(1999);
    });

    it('forbids normal users', async () => {
      const res = await create(payload(), user.token);
      expect(res.status).toBe(403);
    });

    it('rejects a duplicate event code with 409 (case-insensitive)', async () => {
      await create(payload());
      const res = await create(payload({ eventCode: 'conf-2030' }));
      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/event code/i);
    });

    it.each([
      ['missing eventCode', { eventCode: undefined }],
      ['blank name', { name: '  ' }],
      ['missing venue', { venue: undefined }],
      ['missing category', { category: undefined }],
      ['invalid dateTime', { dateTime: 'tomorrow-ish' }],
      ['past dateTime', { dateTime: pastIso(1) }],
      ['negative price', { ticketPrice: -5 }],
      ['price with 3 decimals', { ticketPrice: 1.234 }],
      ['non-numeric price', { ticketPrice: 'free' }],
      ['negative seats', { seatsAvailable: -1 }],
      ['fractional seats', { seatsAvailable: 10.5 }],
      ['string seats', { seatsAvailable: '10' }],
    ])('returns 400 for %s', async (_l, override) => {
      const res = await create(payload(override));
      expect(res.status).toBe(400);
      expect(res.body.error).toBeTruthy();
    });
  });

  describe('GET /api/events', () => {
    it('lists only upcoming events, soonest first', async () => {
      insertEvent(t.db, { name: 'Past', dateTime: pastIso(2) });
      insertEvent(t.db, { name: 'Later', dateTime: futureIso(20) });
      insertEvent(t.db, { name: 'Sooner', dateTime: futureIso(2) });
      const res = await t.api.get('/api/events').set(bearer(user.token));
      expect(res.status).toBe(200);
      expect(res.body.events.map((e) => e.name)).toEqual(['Sooner', 'Later']);
    });

    it('returns an empty list when nothing is upcoming', async () => {
      const res = await t.api.get('/api/events').set(bearer(user.token));
      expect(res.body.events).toEqual([]);
    });
  });

  describe('GET /api/events/:id', () => {
    it('returns one event or 404', async () => {
      const id = insertEvent(t.db, { name: 'Solo' });
      const ok = await t.api.get(`/api/events/${id}`).set(bearer(user.token));
      expect(ok.status).toBe(200);
      expect(ok.body.event.name).toBe('Solo');
      const missing = await t.api.get('/api/events/9999').set(bearer(user.token));
      expect(missing.status).toBe(404);
    });
  });

  describe('GET /api/events/search', () => {
    beforeEach(() => {
      insertEvent(t.db, { name: 'Rock Night', venue: 'Arena One', category: 'Music', dateTime: futureIso(3), ticketPrice: 20 });
      insertEvent(t.db, { name: 'Jazz Evening', venue: 'Blue Room', category: 'Music', dateTime: futureIso(10), ticketPrice: 45 });
      insertEvent(t.db, { name: 'Startup Summit', venue: 'Arena One', category: 'Tech', dateTime: futureIso(20), ticketPrice: 100 });
      insertEvent(t.db, { name: 'Old Rock Fest', venue: 'Arena One', category: 'Music', dateTime: pastIso(5), ticketPrice: 20 });
    });
    const search = (qs) => t.api.get(`/api/events/search?${qs}`).set(bearer(user.token));
    const names = (res) => res.body.events.map((e) => e.name);

    it('filters by name (partial, case-insensitive)', async () => {
      expect(names(await search('name=rock'))).toEqual(['Rock Night']);
    });
    it('filters by venue', async () => {
      expect(names(await search('venue=arena'))).toEqual(['Rock Night', 'Startup Summit']);
    });
    it('filters by category (case-insensitive)', async () => {
      expect(names(await search('category=tech'))).toEqual(['Startup Summit']);
    });
    it('filters by date range', async () => {
      const from = encodeURIComponent(futureIso(5));
      const to = encodeURIComponent(futureIso(15));
      expect(names(await search(`dateFrom=${from}&dateTo=${to}`))).toEqual(['Jazz Evening']);
    });
    it('filters by price range', async () => {
      expect(names(await search('minPrice=30&maxPrice=60'))).toEqual(['Jazz Evening']);
    });
    it('combines filters with AND', async () => {
      expect(names(await search('category=music&maxPrice=30'))).toEqual(['Rock Night']);
    });
    it('treats % and _ in text filters literally', async () => {
      expect(names(await search('name=%25'))).toEqual([]);
    });
    it('excludes past events', async () => {
      expect(names(await search('name=old'))).toEqual([]);
    });
    it.each([['minPrice=abc'], ['dateFrom=nope'], ['minPrice=50&maxPrice=10']])('returns 400 for %s', async (qs) => {
      expect((await search(qs)).status).toBe(400);
    });
  });

  describe('PUT /api/events/:id', () => {
    it('lets an admin update fields', async () => {
      const id = insertEvent(t.db, { eventCode: 'UPD-1' });
      const res = await t.api.put(`/api/events/${id}`).set(bearer(admin.token))
        .send({ name: 'Renamed', ticketPrice: 12.5 });
      expect(res.status).toBe(200);
      expect(res.body.event).toMatchObject({ name: 'Renamed', ticketPrice: 12.5, eventCode: 'UPD-1' });
    });
    it('forbids normal users', async () => {
      const id = insertEvent(t.db);
      const res = await t.api.put(`/api/events/${id}`).set(bearer(user.token)).send({ name: 'X' });
      expect(res.status).toBe(403);
    });
    it('returns 404 for a missing event', async () => {
      const res = await t.api.put('/api/events/9999').set(bearer(admin.token)).send({ name: 'X' });
      expect(res.status).toBe(404);
    });
    it('rejects changing the code to one used by another event (409)', async () => {
      insertEvent(t.db, { eventCode: 'TAKEN' });
      const id = insertEvent(t.db, { eventCode: 'MINE' });
      const res = await t.api.put(`/api/events/${id}`).set(bearer(admin.token)).send({ eventCode: 'taken' });
      expect(res.status).toBe(409);
    });
    it('allows re-saving the same code on the same event', async () => {
      const id = insertEvent(t.db, { eventCode: 'SAME' });
      const res = await t.api.put(`/api/events/${id}`).set(bearer(admin.token)).send({ eventCode: 'SAME', name: 'Y' });
      expect(res.status).toBe(200);
    });
    it('validates updated values', async () => {
      const id = insertEvent(t.db);
      const res = await t.api.put(`/api/events/${id}`).set(bearer(admin.token)).send({ seatsAvailable: -3 });
      expect(res.status).toBe(400);
    });
    it('rejects an empty update body', async () => {
      const id = insertEvent(t.db);
      const res = await t.api.put(`/api/events/${id}`).set(bearer(admin.token)).send({});
      expect(res.status).toBe(400);
    });
  });

  describe('DELETE /api/events/:id', () => {
    it('lets an admin delete an event without bookings', async () => {
      const id = insertEvent(t.db);
      const res = await t.api.delete(`/api/events/${id}`).set(bearer(admin.token));
      expect(res.status).toBe(204);
      expect(t.db.prepare('SELECT COUNT(*) c FROM events').get().c).toBe(0);
    });
    it('forbids normal users', async () => {
      const id = insertEvent(t.db);
      expect((await t.api.delete(`/api/events/${id}`).set(bearer(user.token))).status).toBe(403);
    });
    it('returns 404 for a missing event', async () => {
      expect((await t.api.delete('/api/events/9999').set(bearer(admin.token))).status).toBe(404);
    });
    it('rejects deleting an event that has bookings (history is preserved)', async () => {
      const id = insertEvent(t.db);
      t.db.prepare(`INSERT INTO bookings (user_id, event_id, tickets, total_price_minor, status, booked_at)
                    VALUES (?, ?, 1, 1000, 'cancelled', ?)`).run(user.id, id, new Date().toISOString());
      const res = await t.api.delete(`/api/events/${id}`).set(bearer(admin.token));
      expect(res.status).toBe(409);
      expect(t.db.prepare('SELECT COUNT(*) c FROM events').get().c).toBe(1);
      expect(t.db.prepare('SELECT COUNT(*) c FROM bookings').get().c).toBe(1);
    });
  });
});
