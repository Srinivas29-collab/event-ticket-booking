import jwt from 'jsonwebtoken';
import { unauthorized, forbidden } from '../errors.js';

/** Verifies the Bearer JWT and loads the current user from the database. */
export function authenticate(db, config) {
  const findUser = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?');
  return (req, _res, next) => {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) return next(unauthorized('Missing or malformed Authorization header'));
    try {
      const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
      const user = findUser.get(Number(payload.sub));
      if (!user) return next(unauthorized('User no longer exists'));
      req.user = user;
      return next();
    } catch {
      return next(unauthorized('Invalid or expired token'));
    }
  };
}

export function requireAdmin(req, _res, next) {
  if (req.user?.role !== 'admin') return next(forbidden('Admin access required'));
  return next();
}
