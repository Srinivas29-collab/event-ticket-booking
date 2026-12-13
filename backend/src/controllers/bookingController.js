import { toEvent } from '../services/eventService.js';

export function createBookingController(bookingService) {
  return {
    book: (req, res) => res.status(201).json({ booking: bookingService.book(req.user.id, req.params.id, req.body) }),
    addSeats: (req, res) => res.json({ event: toEvent(bookingService.addSeats(req.params.id, req.body)) }),
    mine: (req, res) => res.json({ bookings: bookingService.listForUser(req.user.id) }),
    cancel: (req, res) => res.json({ booking: bookingService.cancel(req.user.id, req.params.id) }),
  };
}
