import { useState } from 'react';
import { api, errorMessage } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { formatDateTime, formatMoney } from '../utils/format.js';
import { Modal } from './ui.jsx';

export default function BookingModal({ event, onClose, onBooked }) {
  const toast = useToast();
  const [tickets, setTickets] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = Number.isInteger(tickets) && tickets >= 1 && tickets <= event.seatsAvailable;
  // integer minor units to avoid floating point drift
  const total = valid ? (tickets * event.ticketPriceMinor) / 100 : 0;

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api.post(`/events/${event.id}/book`, { tickets });
      toast.success(`Booked ${tickets} ticket(s) for ${event.name}`);
      onBooked();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      toast.error(errorMessage(err));
      onBooked(); // refresh seat counts after a failed attempt (e.g. sold out meanwhile)
    } finally { setBusy(false); }
  }

  return (
    <Modal title={`Book: ${event.name}`} onClose={onClose}>
      <p className="mb-4 text-sm text-slate-600">{event.venue} · {formatDateTime(event.dateTime)}</p>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="tickets">Number of tickets (max {event.seatsAvailable})</label>
          <input id="tickets" type="number" min="1" max={event.seatsAvailable} step="1" className="input"
            value={Number.isNaN(tickets) ? '' : tickets} onChange={(e) => setTickets(e.target.valueAsNumber)} />
        </div>
        <div className="flex items-center justify-between rounded-lg bg-slate-100 px-4 py-3">
          <span className="text-sm text-slate-600">{formatMoney(event.ticketPrice)} × {valid ? tickets : '–'}</span>
          <span className="text-lg font-extrabold">{formatMoney(total)}</span>
        </div>
        {error && <p className="text-sm font-medium text-red-600" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!valid || busy}>{busy ? 'Booking…' : 'Confirm booking'}</button>
        </div>
      </form>
    </Modal>
  );
}
