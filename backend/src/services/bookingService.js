import { badRequest, conflict, forbidden, notFound } from '../errors.js';
import { fromMinorUnits } from '../utils/money.js';
import { isPositiveInt, parseId } from '../utils/parse.js';

const MAX_SEATS_PER_ADDITION = 1_000_000;

export function toBooking(r) {
  return {
    id: r.id, userId: r.user_id, eventId: r.event_id, tickets: r.tickets,
    totalPrice: fromMinorUnits(r.total_price_minor), totalPriceMinor: r.total_price_minor,
    status: r.status, bookedAt: r.booked_at, cancelledAt: r.cancelled_at ?? null,
    ...(r.event_name !== undefined && {
      event: { id: r.event_id, eventCode: r.event_code, name: r.event_name, venue: r.event_venue,
               category: r.event_category, dateTime: r.event_date_time },
    }),
  };
}

export function createBookingService(db) {
  const getEvent = db.prepare('SELECT * FROM events WHERE id = ?');
  const getBooking = db.prepare('SELECT * FROM bookings WHERE id = ?');
  // Conditional update: only succeeds while enough seats remain AND the event has not started.
  const takeSeats = db.prepare(
    `UPDATE events SET seats_available = seats_available - @n
     WHERE id = @id AND seats_available >= @n AND date_time > @now`
  );
  const insertBooking = db.prepare(
    `INSERT INTO bookings (user_id, event_id, tickets, total_price_minor, status, booked_at)
     VALUES (?, ?, ?, ?, 'confirmed', ?)`
  );
  // Conditional update: only a confirmed booking can be cancelled, so seats are restored exactly once.
  const markCancelled = db.prepare(
    "UPDATE bookings SET status = 'cancelled', cancelled_at = ? WHERE id = ? AND status = 'confirmed'"
  );
  const restoreSeats = db.prepare('UPDATE events SET seats_available = seats_available + ? WHERE id = ?');
  const listByUser = db.prepare(
    `SELECT b.*, e.event_code, e.name AS event_name, e.venue AS event_venue,
            e.category AS event_category, e.date_time AS event_date_time
     FROM bookings b JOIN events e ON e.id = b.event_id
     WHERE b.user_id = ? ORDER BY b.booked_at DESC, b.id DESC`
  );

  // IMMEDIATE transactions take the write lock up-front, so competing writers (even on other connections) queue.
  const bookTx = db.transaction((userId, eventId, tickets) => {
    const event = getEvent.get(eventId);
    if (!event) throw notFound('Event not found');
    const now = new Date().toISOString();
    if (event.date_time <= now) throw conflict('Event has already started');
    if (event.seats_available === 0) throw conflict('Event is sold out');
    const result = takeSeats.run({ n: tickets, id: eventId, now });
    if (result.changes === 0) {
      throw conflict(`Not enough seats available (${event.seats_available} remaining)`);
    }
    const info = insertBooking.run(userId, eventId, tickets, tickets * event.ticket_price_minor, now);
    return getBooking.get(info.lastInsertRowid);
  });

  const cancelTx = db.transaction((userId, bookingId) => {
    const booking = getBooking.get(bookingId);
    if (!booking) throw notFound('Booking not found');
    if (booking.user_id !== userId) throw forbidden('You can only cancel your own bookings');
    if (booking.status === 'cancelled') throw conflict('Booking is already cancelled');
    const now = new Date().toISOString();
    const event = getEvent.get(booking.event_id);
    if (event.date_time <= now) throw conflict('Cannot cancel: the event has already started');
    if (markCancelled.run(now, bookingId).changes === 0) throw conflict('Booking is already cancelled');
    restoreSeats.run(booking.tickets, booking.event_id);
    return getBooking.get(bookingId);
  });

  return {
    book(userId, eventIdParam, input = {}) {
      const eventId = parseId(eventIdParam, 'event id');
      if (!isPositiveInt(input.tickets)) throw badRequest('tickets must be a positive whole number');
      return toBooking(bookTx.immediate(userId, eventId, input.tickets));
    },

    cancel(userId, bookingIdParam) {
      return toBooking(cancelTx.immediate(userId, parseId(bookingIdParam, 'booking id')));
    },

    listForUser(userId) {
      return listByUser.all(userId).map(toBooking);
    },

    addSeats(eventIdParam, input = {}) {
      const eventId = parseId(eventIdParam, 'event id');
      if (!isPositiveInt(input.seats) || input.seats > MAX_SEATS_PER_ADDITION) {
        throw badRequest(`seats must be a positive whole number up to ${MAX_SEATS_PER_ADDITION}`);
      }
      const info = db.prepare('UPDATE events SET seats_available = seats_available + ? WHERE id = ?')
        .run(input.seats, eventId);
      if (info.changes === 0) throw notFound('Event not found');
      return getEvent.get(eventId);
    },
  };
}
