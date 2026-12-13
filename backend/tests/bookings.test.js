import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createTestApp, bearer, insertEvent, futureIso, pastIso, TEST_CONFIG } from './appHelpers.js';
import { openDb } from '../src/db/index.js';
import { createApp } from '../src/app.js';

describe('Bookings API', () => {
  let t, admin, alice, bob;
  beforeEach(async () => {
    t = createTestApp();
    admin = await t.createAdmin();
    alice = await t.registerUser({ name: 'Alice' });
    bob = await t.registerUser({ name: 'Bob' });
  });
  afterEach(() => t.cleanup());

  const book = (eventId, body, token = alice.token) =>
    t.api.post(`/api/events/${eventId}/book`).set(bearer(token)).send(body);
  const seats = (id) => t.db.prepare('SELECT seats_available s FROM events WHERE id = ?').get(id).s;
  const bookingRows = () => t.db.prepare('SELECT * FROM bookings').all();
  const insertBooking = (userId, eventId, o = {}) =>
    Number(t.db.prepare(`INSERT INTO bookings (user_id, event_id, tickets, total_price_minor, status, booked_at)
      VALUES (?, ?, ?, ?, ?, ?)`).run(userId, eventId, o.tickets ?? 2, o.total ?? 2000, o.status ?? 'confirmed',
      new Date().toISOString()).lastInsertRowid);

  describe('POST /api/events/:id/book', () => {
    it('requires authentication', async () => {
      const id = insertEvent(t.db);
      expect((await t.api.post(`/api/events/${id}/book`).send({ tickets: 1 })).status).toBe(401);
    });

    it('books tickets, decreases seats and stores the booking with total price', async () => {
      const id = insertEvent(t.db, { ticketPrice: 25, seatsAvailable: 10 });
      const res = await book(id, { tickets: 2 });
      expect(res.status).toBe(201);
      expect(res.body.booking).toMatchObject({
        userId: alice.id, eventId: id, tickets: 2, totalPrice: 50, totalPriceMinor: 5000, status: 'confirmed',
      });
      expect(Date.parse(res.body.booking.bookedAt)).not.toBeNaN();
      expect(seats(id)).toBe(8);
      expect(bookingRows()).toHaveLength(1);
    });

    it('computes totals in integer minor units (3 x 19.99 = 59.97)', async () => {
      const id = insertEvent(t.db, { ticketPrice: 19.99 });
      const res = await book(id, { tickets: 3 });
      expect(res.body.booking.totalPriceMinor).toBe(5997);
      expect(res.body.booking.totalPrice).toBe(59.97);
    });

    it('keeps the booking-time price even if the event price changes later', async () => {
      const id = insertEvent(t.db, { ticketPrice: 10 });
      const { body } = await book(id, { tickets: 2 });
      await t.api.put(`/api/events/${id}`).set(bearer(admin.token)).send({ ticketPrice: 99 });
      const mine = await t.api.get('/api/bookings/me').set(bearer(alice.token));
      expect(mine.body.bookings.find((b) => b.id === body.booking.id).totalPriceMinor).toBe(2000);
    });

    it('allows booking exactly all remaining seats', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 3 });
      expect((await book(id, { tickets: 3 })).status).toBe(201);
      expect(seats(id)).toBe(0);
    });

    it.each([
      ['zero', { tickets: 0 }],
      ['negative', { tickets: -2 }],
      ['fractional', { tickets: 1.5 }],
      ['missing', {}],
      ['string', { tickets: '2' }],
      ['null', { tickets: null }],
    ])('rejects %s ticket counts with 400 and leaves seats unchanged', async (_l, body) => {
      const id = insertEvent(t.db, { seatsAvailable: 10 });
      const res = await book(id, body);
      expect(res.status).toBe(400);
      expect(seats(id)).toBe(10);
      expect(bookingRows()).toHaveLength(0);
    });

    it('rejects more tickets than available with 409 and leaves seats unchanged', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 5 });
      const res = await book(id, { tickets: 6 });
      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/seats/i);
      expect(seats(id)).toBe(5);
      expect(bookingRows()).toHaveLength(0);
    });

    it('rejects booking a sold-out event', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 0 });
      const res = await book(id, { tickets: 1 });
      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/sold out/i);
    });

    it('rejects booking a past event', async () => {
      const id = insertEvent(t.db, { dateTime: pastIso(3), seatsAvailable: 10 });
      const res = await book(id, { tickets: 1 });
      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/started|past/i);
      expect(seats(id)).toBe(10);
    });

    it('rejects an event that started a moment ago', async () => {
      const id = insertEvent(t.db, { dateTime: new Date(Date.now() - 1000).toISOString() });
      expect((await book(id, { tickets: 1 })).status).toBe(409);
    });

    it('returns 404 for an unknown event and 400 for a malformed id', async () => {
      expect((await book(9999, { tickets: 1 })).status).toBe(404);
      expect((await book('abc', { tickets: 1 })).status).toBe(400);
    });
  });

  describe('concurrency', () => {
    it('never overbooks under parallel requests (10 buyers, 5 seats)', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 5 });
      const buyers = await Promise.all(Array.from({ length: 10 }, () => t.registerUser()));
      const results = await Promise.all(buyers.map((b) => book(id, { tickets: 1 }, b.token)));
      expect(results.filter((r) => r.status === 201)).toHaveLength(5);
      expect(results.filter((r) => r.status === 409)).toHaveLength(5);
      expect(seats(id)).toBe(0);
      expect(bookingRows()).toHaveLength(5);
    });

    it('never overbooks with multi-ticket parallel requests (3 x 2 tickets, 5 seats)', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 5 });
      const results = await Promise.all([1, 2, 3].map(() => book(id, { tickets: 2 })));
      expect(results.filter((r) => r.status === 201)).toHaveLength(2);
      expect(seats(id)).toBe(1);
    });

    it('never overbooks when two separate DB connections compete for the same seats', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 4 });
      const second = openDb(t.path);
      try {
        const apiB = request(createApp({ db: second, config: TEST_CONFIG }));
        const calls = Array.from({ length: 8 }, (_, i) =>
          (i % 2 ? apiB : t.api).post(`/api/events/${id}/book`).set(bearer(alice.token)).send({ tickets: 1 }));
        const results = await Promise.all(calls);
        expect(results.filter((r) => r.status === 201)).toHaveLength(4);
        expect(seats(id)).toBe(0);
        expect(bookingRows()).toHaveLength(4);
      } finally { second.close(); }
    });

    it('restores seats only once when a booking is cancelled in parallel', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 10 });
      const { body } = await book(id, { tickets: 4 });
      const cancels = await Promise.all(Array.from({ length: 5 }, () =>
        t.api.post(`/api/bookings/${body.booking.id}/cancel`).set(bearer(alice.token))));
      expect(cancels.filter((r) => r.status === 200)).toHaveLength(1);
      expect(seats(id)).toBe(10);
    });
  });

  describe('GET /api/bookings/me', () => {
    it('requires authentication', async () => {
      expect((await t.api.get('/api/bookings/me')).status).toBe(401);
    });

    it('returns only the caller\'s bookings (newest first) including cancelled ones and event details', async () => {
      const e1 = insertEvent(t.db, { name: 'One', venue: 'V1' });
      const e2 = insertEvent(t.db, { name: 'Two' });
      const a1 = insertBooking(alice.id, e1);
      const a2 = insertBooking(alice.id, e2, { status: 'cancelled' });
      insertBooking(bob.id, e1);
      const res = await t.api.get('/api/bookings/me').set(bearer(alice.token));
      expect(res.status).toBe(200);
      expect(res.body.bookings.map((b) => b.id)).toEqual([a2, a1]);
      expect(res.body.bookings.every((b) => b.userId === alice.id)).toBe(true);
      expect(res.body.bookings[1].event).toMatchObject({ id: e1, name: 'One', venue: 'V1' });
      expect(res.body.bookings[0].status).toBe('cancelled');
    });

    it('returns an empty list for a user with no bookings', async () => {
      const res = await t.api.get('/api/bookings/me').set(bearer(bob.token));
      expect(res.body.bookings).toEqual([]);
    });
  });

  describe('POST /api/bookings/:id/cancel', () => {
    it('requires authentication', async () => {
      expect((await t.api.post('/api/bookings/1/cancel')).status).toBe(401);
    });

    it('cancels the owner\'s booking, restores seats and marks it cancelled', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 10 });
      const { body } = await book(id, { tickets: 3 });
      expect(seats(id)).toBe(7);
      const res = await t.api.post(`/api/bookings/${body.booking.id}/cancel`).set(bearer(alice.token));
      expect(res.status).toBe(200);
      expect(res.body.booking.status).toBe('cancelled');
      expect(res.body.booking.cancelledAt).toBeTruthy();
      expect(seats(id)).toBe(10);
    });

    it('lets freed seats be booked again', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 2 });
      const { body } = await book(id, { tickets: 2 });
      expect((await book(id, { tickets: 1 }, bob.token)).status).toBe(409);
      await t.api.post(`/api/bookings/${body.booking.id}/cancel`).set(bearer(alice.token));
      expect((await book(id, { tickets: 2 }, bob.token)).status).toBe(201);
    });

    it('forbids cancelling someone else\'s booking (even for admins) and changes nothing', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 10 });
      const { body } = await book(id, { tickets: 2 });
      for (const who of [bob, admin]) {
        const res = await t.api.post(`/api/bookings/${body.booking.id}/cancel`).set(bearer(who.token));
        expect(res.status).toBe(403);
      }
      expect(seats(id)).toBe(8);
      expect(bookingRows()[0].status).toBe('confirmed');
    });

    it('prevents double cancellation and does not restore seats twice', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 10 });
      const { body } = await book(id, { tickets: 2 });
      await t.api.post(`/api/bookings/${body.booking.id}/cancel`).set(bearer(alice.token));
      const again = await t.api.post(`/api/bookings/${body.booking.id}/cancel`).set(bearer(alice.token));
      expect(again.status).toBe(409);
      expect(again.body.error).toMatch(/already cancelled/i);
      expect(seats(id)).toBe(10);
    });

    it('rejects cancellation once the event has started', async () => {
      const id = insertEvent(t.db, { dateTime: pastIso(1), seatsAvailable: 5 });
      const bId = insertBooking(alice.id, id);
      const res = await t.api.post(`/api/bookings/${bId}/cancel`).set(bearer(alice.token));
      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/started/i);
      expect(seats(id)).toBe(5);
      expect(bookingRows()[0].status).toBe('confirmed');
    });

    it('returns 404 for an unknown booking and 400 for a malformed id', async () => {
      expect((await t.api.post('/api/bookings/9999/cancel').set(bearer(alice.token))).status).toBe(404);
      expect((await t.api.post('/api/bookings/abc/cancel').set(bearer(alice.token))).status).toBe(400);
    });
  });

  describe('POST /api/events/:id/add-seats', () => {
    const add = (id, body, token = admin.token) =>
      t.api.post(`/api/events/${id}/add-seats`).set(bearer(token)).send(body);

    it('lets an admin add seats', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 10 });
      const res = await add(id, { seats: 50 });
      expect(res.status).toBe(200);
      expect(res.body.event.seatsAvailable).toBe(60);
      expect(seats(id)).toBe(60);
    });

    it('re-opens a sold-out event for booking', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 0 });
      await add(id, { seats: 2 });
      expect((await book(id, { tickets: 2 })).status).toBe(201);
    });

    it('forbids normal users and requires authentication', async () => {
      const id = insertEvent(t.db, { seatsAvailable: 10 });
      expect((await add(id, { seats: 5 }, alice.token)).status).toBe(403);
      expect((await t.api.post(`/api/events/${id}/add-seats`).send({ seats: 5 })).status).toBe(401);
      expect(seats(id)).toBe(10);
    });

    it.each([
      ['zero', { seats: 0 }], ['negative', { seats: -5 }], ['fractional', { seats: 2.5 }],
      ['missing', {}], ['string', { seats: '10' }],
    ])('rejects %s seat quantities with 400 and changes nothing', async (_l, body) => {
      const id = insertEvent(t.db, { seatsAvailable: 10 });
      expect((await add(id, body)).status).toBe(400);
      expect(seats(id)).toBe(10);
    });

    it('returns 404 for an unknown event', async () => {
      expect((await add(9999, { seats: 5 })).status).toBe(404);
    });
  });
});
