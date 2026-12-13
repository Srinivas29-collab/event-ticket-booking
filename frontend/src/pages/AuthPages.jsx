import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { errorMessage } from '../api/client.js';

function AuthForm({ mode }) {
  const isRegister = mode === 'register';
  const { user, login, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (user) return <Navigate to="/" replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (isRegister) await register(form.name, form.email, form.password);
      else await login(form.email, form.password);
      toast.success(isRegister ? 'Account created. Welcome!' : 'Welcome back!');
      navigate('/');
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <main className="mx-auto mt-10 w-full max-w-md px-4">
      <div className="card p-8">
        <h1 className="text-2xl font-extrabold">{isRegister ? 'Create your account' : 'Sign in'}</h1>
        <p className="mt-1 text-sm text-slate-500">{isRegister ? 'Book tickets to upcoming events.' : 'Welcome back to TicketHub.'}</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          {isRegister && (
            <div><label className="label" htmlFor="name">Name</label>
              <input id="name" className="input" required value={form.name} onChange={set('name')} /></div>
          )}
          <div><label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" className="input" required value={form.email} onChange={set('email')} /></div>
          <div><label className="label" htmlFor="password">Password {isRegister && '(min 8 characters)'}</label>
            <input id="password" type="password" className="input" required minLength={isRegister ? 8 : undefined}
              value={form.password} onChange={set('password')} /></div>
          {error && <p className="text-sm font-medium text-red-600" role="alert">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Please wait…' : isRegister ? 'Register' : 'Sign in'}</button>
        </form>
        <p className="mt-5 text-center text-sm text-slate-500">
          {isRegister ? <>Already registered? <Link className="font-semibold text-indigo-600" to="/login">Sign in</Link></>
            : <>New here? <Link className="font-semibold text-indigo-600" to="/register">Create an account</Link></>}
        </p>
      </div>
    </main>
  );
}
export const LoginPage = () => <AuthForm mode="login" />;
export const RegisterPage = () => <AuthForm mode="register" />;
