import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const link = ({ isActive }) =>
  `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`;

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <nav className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <span className="text-lg font-extrabold text-indigo-700">🎟️ TicketHub</span>
        {user && (
          <div className="flex flex-wrap items-center gap-1">
            <NavLink to="/" end className={link}>Events</NavLink>
            <NavLink to="/bookings" className={link}>My Bookings</NavLink>
            {user.role === 'admin' && <NavLink to="/admin" className={link}>Admin</NavLink>}
            <span className="mx-2 hidden text-sm text-slate-500 sm:inline">{user.name}</span>
            <button className="btn-secondary py-1.5!" onClick={() => { logout(); navigate('/login'); }}>Logout</button>
          </div>
        )}
      </nav>
    </header>
  );
}
