import { Router } from 'express';
import { authenticate, requireAdmin } from '../middleware/auth.js';

export function eventRoutes({ db, config, eventController }) {
  const r = Router();
  r.use(authenticate(db, config));
  r.get('/', eventController.list);
  r.get('/search', eventController.search); // must be registered before '/:id'
  r.post('/', requireAdmin, eventController.create);
  r.get('/:id', eventController.get);
  r.put('/:id', requireAdmin, eventController.update);
  r.delete('/:id', requireAdmin, eventController.remove);
  return r;
}
