import bcrypt from 'bcryptjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Creates an admin user from env vars (ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD). Never overwrites existing users. */
export function seedAdmin(db, env, { bcryptRounds = 10 } = {}) {
  const email = String(env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = env.ADMIN_PASSWORD;
  const name = String(env.ADMIN_NAME ?? 'Admin').trim() || 'Admin';
  if (!EMAIL_RE.test(email)) throw new Error('ADMIN_EMAIL must be set to a valid email');
  if (typeof password !== 'string' || password.length < 12) {
    throw new Error('ADMIN_PASSWORD must be set and at least 12 characters');
  }
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return { created: false, email };
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')")
    .run(name, email, bcrypt.hashSync(password, bcryptRounds));
  return { created: true, email };
}
