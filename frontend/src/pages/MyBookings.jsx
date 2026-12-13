import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { EmptyState, Modal, Spinner, StatusBadge } from '../components/ui.jsx';
import { formatDateTime, formatMoney, hasStarted } from '../utils/format.js';

export default function MyBookings() {
  const toast = useToast();
  const [bookings, setBookings] = useState(null);
  const [toCancel, setToCancel] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setBookings((await api.get('/bookings/me')).data.bookings); }
    catch (err) { toast.error(errorMessage(err)); setBookings([]); }
  }, [toast]);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirmCancel() {
    setBusy(true);
    try {
      await api.post(`/bookings/${toCancel.id}/cancel`);
      toast.success('Booking cancelled. Seats were released.');
    } catch (err) { toast.error(errorMessage(err)); }
    finally { setBusy(false); setToCancel(null); load(); }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-extrabold">My bookings</h1>
      <div className="mt-6 space-y-3">
        {bookings === null ? <Spinner label="Loading bookings…" /> : bookings.length === 0 ? (
          <EmptyState title="You haven't booked anything yet" hint="Browse upcoming events and book your first tickets." />
        ) : bookings.map((b) => {
          const canCancel = b.status === 'confirmed' && !hasStarted(b.event.dateTime);
          return (
            <article key={b.id} className="card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-bold">{b.event.name}</h2><StatusBadge status={b.status} />
                </div>
                <p className="mt-1 text-sm text-slate-600">{b.event.venue} · {formatDateTime(b.event.dateTime)}</p>
                <p className="text-sm text-slate-500">
                  {b.tickets} ticket(s) · <strong>{formatMoney(b.totalPrice)}</strong> · booked {formatDateTime(b.bookedAt)}
                </p>
              </div>
              {canCancel && <button className="btn-secondary shrink-0" onClick={() => setToCancel(b)}>Cancel booking</button>}
            </article>
          );
        })}
      </div>
      {toCancel && (
        <Modal title="Cancel this booking?" onClose={() => setToCancel(null)}>
          <p className="text-sm text-slate-600">{toCancel.tickets} ticket(s) for <strong>{toCancel.event.name}</strong> will be cancelled and the seats released.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setToCancel(null)}>Keep booking</button>
            <button className="btn-danger" disabled={busy} onClick={confirmCancel}>{busy ? 'Cancelling…' : 'Yes, cancel'}</button>
          </div>
        </Modal>
      )}
    </main>
  );
}
