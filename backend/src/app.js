import express from 'express';
import cors from 'cors';
import { createAuthService } from './services/authService.js';
import { createAuthController } from './controllers/authController.js';
import { authRoutes } from './routes/authRoutes.js';
import { createEventService } from './services/eventService.js';
import { createEventController } from './controllers/eventController.js';
import { eventRoutes } from './routes/eventRoutes.js';
import { createBookingService } from './services/bookingService.js';
import { createBookingController } from './controllers/bookingController.js';
import { bookingRoutes } from './routes/bookingRoutes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp({ db, config }) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10kb' }));

  const authController = createAuthController(createAuthService(db, config));
  app.use('/api/auth', authRoutes({ db, config, authController }));

  const bookingController = createBookingController(createBookingService(db));
  app.use('/api', bookingRoutes({ db, config, bookingController }));

  const eventController = createEventController(createEventService(db));
  app.use('/api/events', eventRoutes({ db, config, eventController }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
