import { Router } from 'express';
import { authenticate, requireAdmin } from '../middleware/auth.js';

/** Mounted at /api. Auth is applied per route so it never intercepts unrelated /api paths. */
export function bookingRoutes({ db, config, bookingController }) {
  const r = Router();
  const auth = authenticate(db, config);
  r.post('/events/:id/book', auth, bookingController.book);
  r.post('/events/:id/add-seats', auth, requireAdmin, bookingController.addSeats);
  r.get('/bookings/me', auth, bookingController.mine);
  r.post('/bookings/:id/cancel', auth, bookingController.cancel);
  return r;
}
