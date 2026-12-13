import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { badRequest, conflict, unauthorized } from '../errors.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Used to keep response time similar when the email does not exist.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 4);

export function createAuthService(db, config) {
  const insertUser = db.prepare(
    "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'user')"
  );
  const byEmail = db.prepare('SELECT * FROM users WHERE email = ?');

  const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

  function validateRegistration({ name, email, password } = {}) {
    if (typeof name !== 'string' || !name.trim()) throw badRequest('Name is required');
    if (name.trim().length > 100) throw badRequest('Name must be at most 100 characters');
    if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) throw badRequest('A valid email is required');
    if (typeof password !== 'string') throw badRequest('Password is required');
    if (password.length < 8) throw badRequest('Password must be at least 8 characters');
    if (Buffer.byteLength(password) > 72) throw badRequest('Password must be at most 72 bytes');
  }

  function register(input) {
    validateRegistration(input);
    const email = input.email.trim().toLowerCase();
    if (byEmail.get(email)) throw conflict('Email already registered');
    const hash = bcrypt.hashSync(input.password, config.bcryptRounds);
    try {
      // role is hard-coded to 'user' in the SQL: public registration can never create admins
      const info = insertUser.run(input.name.trim(), email, hash);
      return publicUser(byEmail.get(email) ?? { id: info.lastInsertRowid });
    } catch (e) {
      if (String(e.code).startsWith('SQLITE_CONSTRAINT')) throw conflict('Email already registered');
      throw e;
    }
  }

  function login({ email, password } = {}) {
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      throw badRequest('Email and password are required');
    }
    const user = byEmail.get(email.trim().toLowerCase());
    const ok = bcrypt.compareSync(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok) throw unauthorized('Invalid credentials');
    const token = jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, {
      algorithm: 'HS256',
      expiresIn: config.jwtExpiresIn,
    });
    return { token, user: publicUser(user) };
  }

  return { register, login };
}
