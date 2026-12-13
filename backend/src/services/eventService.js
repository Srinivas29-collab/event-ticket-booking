import { badRequest, conflict, notFound } from '../errors.js';
import { toMinorUnits, fromMinorUnits } from '../utils/money.js';
import { parseId } from '../utils/parse.js';

const ISO_RE = /^\d{4}-\d{2}-\d{2}/;
const FIELD_COLUMNS = {
  eventCode: 'event_code', name: 'name', venue: 'venue', category: 'category',
  dateTime: 'date_time', ticketPriceMinor: 'ticket_price_minor', seatsAvailable: 'seats_available',
};

export function toEvent(r) {
  return {
    id: r.id, eventCode: r.event_code, name: r.name, venue: r.venue, category: r.category,
    dateTime: r.date_time, ticketPrice: fromMinorUnits(r.ticket_price_minor),
    ticketPriceMinor: r.ticket_price_minor, seatsAvailable: r.seats_available,
  };
}

const text = (v, label, max = 120) => {
  if (typeof v !== 'string' || !v.trim()) throw badRequest(`${label} is required`);
  if (v.trim().length > max) throw badRequest(`${label} must be at most ${max} characters`);
  return v.trim();
};

function parseDate(v, label) {
  const d = typeof v === 'string' && ISO_RE.test(v) ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) throw badRequest(`${label} must be a valid ISO date-time`);
  return d;
}

/** Validates the fields present in `input`; on create every field is required. */
function validateEventInput(input, { partial, requireFuture }) {
  const out = {};
  const has = (k) => input[k] !== undefined;
  const need = (k) => !partial || has(k);

  if (need('eventCode')) out.eventCode = text(input.eventCode, 'eventCode', 40).toUpperCase();
  if (need('name')) out.name = text(input.name, 'name');
  if (need('venue')) out.venue = text(input.venue, 'venue');
  if (need('category')) out.category = text(input.category, 'category', 60);
  if (need('dateTime')) {
    const d = parseDate(input.dateTime, 'dateTime');
    if (requireFuture && d.getTime() <= Date.now()) throw badRequest('dateTime must be in the future');
    out.dateTime = d.toISOString();
  }
  if (need('ticketPrice')) {
    const minor = toMinorUnits(input.ticketPrice);
    if (minor === null || minor < 0) throw badRequest('ticketPrice must be a non-negative number with at most 2 decimals');
    out.ticketPriceMinor = minor;
  }
  if (need('seatsAvailable')) {
    if (!Number.isInteger(input.seatsAvailable) || input.seatsAvailable < 0) {
      throw badRequest('seatsAvailable must be a non-negative whole number');
    }
    out.seatsAvailable = input.seatsAvailable;
  }
  return out;
}

export function createEventService(db) {
  const byId = db.prepare('SELECT * FROM events WHERE id = ?');
  const codeOwner = db.prepare('SELECT id FROM events WHERE UPPER(event_code) = ?');
  const bookingCount = db.prepare('SELECT COUNT(*) AS c FROM bookings WHERE event_id = ?');

  function assertCodeFree(code, exceptId = null) {
    const owner = codeOwner.get(code);
    if (owner && owner.id !== exceptId) throw conflict('Event code already exists');
  }

  function getEvent(idParam) {
    const row = byId.get(parseId(idParam, 'event id'));
    if (!row) throw notFound('Event not found');
    return toEvent(row);
  }

  function createEvent(input = {}) {
    const v = validateEventInput(input, { partial: false, requireFuture: true });
    assertCodeFree(v.eventCode);
    try {
      const info = db.prepare(
        `INSERT INTO events (event_code, name, venue, category, date_time, ticket_price_minor, seats_available)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(v.eventCode, v.name, v.venue, v.category, v.dateTime, v.ticketPriceMinor, v.seatsAvailable);
      return toEvent(byId.get(info.lastInsertRowid));
    } catch (e) {
      if (String(e.code).startsWith('SQLITE_CONSTRAINT')) throw conflict('Event code already exists');
      throw e;
    }
  }

  function listUpcoming() {
    return db.prepare('SELECT * FROM events WHERE date_time > ? ORDER BY date_time ASC, id ASC')
      .all(new Date().toISOString()).map(toEvent);
  }

  const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

  function search(q = {}) {
    const where = ['date_time > ?'];
    const params = [new Date().toISOString()];
    const str = (k) => {
      if (q[k] === undefined || q[k] === '') return null;
      if (typeof q[k] !== 'string') throw badRequest(`${k} must be a single value`);
      return q[k].trim() || null;
    };
    const num = (k) => {
      const s = str(k);
      if (s === null) return null;
      const n = Number(s);
      if (!Number.isFinite(n) || n < 0) throw badRequest(`${k} must be a non-negative number`);
      return n;
    };
    const date = (k) => { const s = str(k); return s === null ? null : parseDate(s, k); };

    const name = str('name'), venue = str('venue'), category = str('category');
    if (name) { where.push("name LIKE ? ESCAPE '\\'"); params.push(`%${escapeLike(name)}%`); }
    if (venue) { where.push("venue LIKE ? ESCAPE '\\'"); params.push(`%${escapeLike(venue)}%`); }
    if (category) { where.push('LOWER(category) = LOWER(?)'); params.push(category); }

    const from = date('dateFrom'), to = date('dateTo');
    if (from && to && from > to) throw badRequest('dateFrom must not be after dateTo');
    if (from) { where.push('date_time >= ?'); params.push(from.toISOString()); }
    if (to) { where.push('date_time <= ?'); params.push(to.toISOString()); }

    const min = num('minPrice'), max = num('maxPrice');
    if (min !== null && max !== null && min > max) throw badRequest('minPrice must not exceed maxPrice');
    if (min !== null) { where.push('ticket_price_minor >= ?'); params.push(Math.round(min * 100)); }
    if (max !== null) { where.push('ticket_price_minor <= ?'); params.push(Math.round(max * 100)); }

    return db.prepare(`SELECT * FROM events WHERE ${where.join(' AND ')} ORDER BY date_time ASC, id ASC`)
      .all(...params).map(toEvent);
  }

  function updateEvent(idParam, input = {}) {
    const id = parseId(idParam, 'event id');
    if (!byId.get(id)) throw notFound('Event not found');
    const v = validateEventInput(input, { partial: true, requireFuture: false });
    const keys = Object.keys(v);
    if (keys.length === 0) throw badRequest('No updatable fields provided');
    if (v.eventCode) assertCodeFree(v.eventCode, id);
    const sets = keys.map((k) => `${FIELD_COLUMNS[k]} = ?`).join(', ');
    try {
      db.prepare(`UPDATE events SET ${sets} WHERE id = ?`).run(...keys.map((k) => v[k]), id);
    } catch (e) {
      if (String(e.code).startsWith('SQLITE_CONSTRAINT')) throw conflict('Event code already exists');
      throw e;
    }
    return toEvent(byId.get(id));
  }

  function deleteEvent(idParam) {
    const id = parseId(idParam, 'event id');
    if (!byId.get(id)) throw notFound('Event not found');
    // Design decision: booking history is preserved, so events with any booking cannot be deleted.
    if (bookingCount.get(id).c > 0) throw conflict('Cannot delete an event that has bookings');
    db.prepare('DELETE FROM events WHERE id = ?').run(id);
  }

  return { createEvent, listUpcoming, search, getEvent, updateEvent, deleteEvent };
}
