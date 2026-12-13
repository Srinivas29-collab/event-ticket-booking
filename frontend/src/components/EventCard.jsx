import { formatDateTime, formatMoney, hasStarted } from '../utils/format.js';

export default function EventCard({ event, onBook }) {
  const started = hasStarted(event.dateTime);
  const soldOut = event.seatsAvailable === 0;
  const disabled = started || soldOut;
  return (
    <article className="card flex flex-col p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">{event.category}</span>
        <span className="text-xs text-slate-400">{event.eventCode}</span>
      </div>
      <h3 className="text-lg font-bold leading-tight">{event.name}</h3>
      <dl className="mt-3 space-y-1 text-sm text-slate-600">
        <div className="flex gap-2"><dt aria-label="Venue">📍</dt><dd>{event.venue}</dd></div>
        <div className="flex gap-2"><dt aria-label="Date">🗓️</dt><dd>{formatDateTime(event.dateTime)}</dd></div>
        <div className="flex gap-2"><dt aria-label="Seats">💺</dt>
          <dd className={soldOut ? 'font-semibold text-red-600' : ''}>{soldOut ? 'Sold out' : `${event.seatsAvailable} seats left`}</dd></div>
      </dl>
      <div className="mt-auto flex items-center justify-between pt-5">
        <span className="text-xl font-extrabold">{formatMoney(event.ticketPrice)}</span>
        <button className="btn-primary" disabled={disabled} onClick={() => onBook(event)}>
          {started ? 'Started' : soldOut ? 'Sold out' : 'Book'}
        </button>
      </div>
    </article>
  );
}
