import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { EmptyState, Modal, Spinner } from '../components/ui.jsx';
import { formatDateTime, formatMoney, fromLocalInput, toLocalInput } from '../utils/format.js';

const BLANK = { eventCode: '', name: '', venue: '', category: '', dateTime: '', ticketPrice: '', seatsAvailable: '' };

function EventForm({ event, onClose, onSaved }) {
  const toast = useToast();
  const editing = Boolean(event);
  const [f, setF] = useState(editing ? { ...event, dateTime: toLocalInput(event.dateTime) } : BLANK);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const body = {
      eventCode: f.eventCode, name: f.name, venue: f.venue, category: f.category,
      dateTime: f.dateTime ? fromLocalInput(f.dateTime) : '',
      ticketPrice: Number(f.ticketPrice), seatsAvailable: Number(f.seatsAvailable),
    };
    try {
      if (editing) await api.put(`/events/${event.id}`, body); else await api.post('/events', body);
      toast.success(editing ? 'Event updated' : 'Event created');
      onSaved(); onClose();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  const field = (k, label, type = 'text', extra = {}) => (
    <div><label className="label" htmlFor={`e-${k}`}>{label}</label>
      <input id={`e-${k}`} type={type} className="input" required value={f[k]} onChange={set(k)} {...extra} /></div>
  );
  return (
    <Modal title={editing ? 'Edit event' : 'Create event'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {field('eventCode', 'Event code (unique)')}
        {field('name', 'Name')}
        {field('venue', 'Venue')}
        {field('category', 'Category')}
        {field('dateTime', 'Date & time', 'datetime-local')}
        <div className="grid grid-cols-2 gap-3">
          {field('ticketPrice', 'Ticket price (₹)', 'number', { min: 0, step: '0.01' })}
          {field('seatsAvailable', 'Seats', 'number', { min: 0, step: 1 })}
        </div>
        {error && <p className="text-sm font-medium text-red-600" role="alert">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

function AddSeats({ event, onClose, onSaved }) {
  const toast = useToast();
  const [seats, setSeats] = useState(10);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault(); setError('');
    try {
      await api.post(`/events/${event.id}/add-seats`, { seats });
      toast.success(`Added ${seats} seats`); onSaved(); onClose();
    } catch (err) { setError(errorMessage(err)); }
  }
  return (
    <Modal title={`Add seats: ${event.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">Currently {event.seatsAvailable} seats available.</p>
        <div><label className="label" htmlFor="seats">Seats to add</label>
          <input id="seats" type="number" min="1" step="1" className="input" value={Number.isNaN(seats) ? '' : seats}
            onChange={(e) => setSeats(e.target.valueAsNumber)} /></div>
        {error && <p className="text-sm font-medium text-red-600" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary">Add seats</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Admin() {
  const toast = useToast();
  const [events, setEvents] = useState(null);
  const [modal, setModal] = useState(null); // {type:'form'|'seats'|'delete', event?}

  const load = useCallback(async () => {
    try { setEvents((await api.get('/events')).data.events); }
    catch (err) { toast.error(errorMessage(err)); setEvents([]); }
  }, [toast]);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function remove(ev) {
    try { await api.delete(`/events/${ev.id}`); toast.success('Event deleted'); }
    catch (err) { toast.error(errorMessage(err)); }
    finally { setModal(null); load(); }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Admin dashboard</h1>
        <button className="btn-primary" onClick={() => setModal({ type: 'form' })}>+ New event</button>
      </div>
      <div className="mt-6">
        {events === null ? <Spinner /> : events.length === 0 ? (
          <EmptyState title="No upcoming events" hint="Create your first event to get started." />
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="p-3">Code</th><th className="p-3">Event</th><th className="p-3">When</th>
                  <th className="p-3">Price</th><th className="p-3">Seats</th><th className="p-3 text-right">Actions</th></tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={ev.id} className="border-b border-slate-100 last:border-0">
                    <td className="p-3 font-mono text-xs">{ev.eventCode}</td>
                    <td className="p-3"><div className="font-semibold">{ev.name}</div><div className="text-xs text-slate-500">{ev.venue} · {ev.category}</div></td>
                    <td className="p-3">{formatDateTime(ev.dateTime)}</td>
                    <td className="p-3">{formatMoney(ev.ticketPrice)}</td>
                    <td className="p-3">{ev.seatsAvailable}</td>
                    <td className="p-3">
                      <div className="flex justify-end gap-2">
                        <button className="btn-secondary px-3! py-1!" onClick={() => setModal({ type: 'seats', event: ev })}>+ Seats</button>
                        <button className="btn-secondary px-3! py-1!" onClick={() => setModal({ type: 'form', event: ev })}>Edit</button>
                        <button className="btn-danger px-3! py-1!" onClick={() => setModal({ type: 'delete', event: ev })}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {modal?.type === 'form' && <EventForm event={modal.event} onClose={() => setModal(null)} onSaved={load} />}
      {modal?.type === 'seats' && <AddSeats event={modal.event} onClose={() => setModal(null)} onSaved={load} />}
      {modal?.type === 'delete' && (
        <Modal title="Delete event?" onClose={() => setModal(null)}>
          <p className="text-sm text-slate-600">Delete <strong>{modal.event.name}</strong>? Events that already have bookings cannot be deleted, so booking history is preserved.</p>
          <div className="mt-5 flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setModal(null)}>Cancel</button>
            <button className="btn-danger" onClick={() => remove(modal.event)}>Delete</button>
          </div>
        </Modal>
      )}
    </main>
  );
}
