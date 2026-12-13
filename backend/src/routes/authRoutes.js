import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';

export function authRoutes({ db, config, authController }) {
  const r = Router();
  r.post('/register', authController.register);
  r.post('/login', authController.login);
  r.get('/me', authenticate(db, config), authController.me);
  return r;
}
