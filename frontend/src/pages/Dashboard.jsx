import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import EventCard from '../components/EventCard.jsx';
import BookingModal from '../components/BookingModal.jsx';
import { EmptyState, Spinner } from '../components/ui.jsx';
import { fromLocalInput } from '../utils/format.js';

const EMPTY = { name: '', venue: '', category: '', dateFrom: '', dateTo: '', minPrice: '', maxPrice: '' };

export default function Dashboard() {
  const toast = useToast();
  const [filters, setFilters] = useState(EMPTY);
  const [events, setEvents] = useState(null);
  const [selected, setSelected] = useState(null);

  const load = useCallback(async (f = filters) => {
    const params = {};
    for (const [k, v] of Object.entries(f)) {
      if (v === '') continue;
      params[k] = k.startsWith('date') ? fromLocalInput(v) : v;
    }
    try {
      const res = await api.get('/events/search', { params });
      setEvents(res.data.events);
    } catch (err) { toast.error(errorMessage(err)); setEvents((e) => e ?? []); }
  }, [filters, toast]);

  useEffect(() => { load(EMPTY); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });
  const submit = (e) => { e.preventDefault(); setEvents(null); load(); };
  const reset = () => { setFilters(EMPTY); setEvents(null); load(EMPTY); };
  const filtersActive = Object.values(filters).some(Boolean);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-extrabold">Upcoming events</h1>
      <form onSubmit={submit} className="card mt-4 grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Search filters">
        <div><label className="label" htmlFor="f-name">Name</label><input id="f-name" className="input" value={filters.name} onChange={set('name')} /></div>
        <div><label className="label" htmlFor="f-venue">Venue</label><input id="f-venue" className="input" value={filters.venue} onChange={set('venue')} /></div>
        <div><label className="label" htmlFor="f-cat">Category</label><input id="f-cat" className="input" value={filters.category} onChange={set('category')} /></div>
        <div className="grid grid-cols-2 gap-2">
          <div><label className="label" htmlFor="f-min">Min price</label><input id="f-min" type="number" min="0" className="input" value={filters.minPrice} onChange={set('minPrice')} /></div>
          <div><label className="label" htmlFor="f-max">Max price</label><input id="f-max" type="number" min="0" className="input" value={filters.maxPrice} onChange={set('maxPrice')} /></div>
        </div>
        <div><label className="label" htmlFor="f-from">From date</label><input id="f-from" type="datetime-local" className="input" value={filters.dateFrom} onChange={set('dateFrom')} /></div>
        <div><label className="label" htmlFor="f-to">To date</label><input id="f-to" type="datetime-local" className="input" value={filters.dateTo} onChange={set('dateTo')} /></div>
        <div className="flex items-end gap-2 sm:col-span-2">
          <button className="btn-primary">Search</button>
          <button type="button" className="btn-secondary" onClick={reset}>Reset</button>
        </div>
      </form>

      <section className="mt-6">
        {events === null ? <Spinner label="Loading events…" /> : events.length === 0 ? (
          <EmptyState title={filtersActive ? 'No events match your filters' : 'No upcoming events yet'}
            hint={filtersActive ? 'Try widening your search.' : 'Check back soon.'} />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((ev) => <EventCard key={ev.id} event={ev} onBook={setSelected} />)}
          </div>
        )}
      </section>

      {selected && <BookingModal event={selected} onClose={() => setSelected(null)} onBooked={() => load()} />}
    </main>
  );
}
