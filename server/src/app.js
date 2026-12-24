import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { ROOT } from './config.js';
import { errorHandler, HttpError } from './errors.js';
import accounts from './routes/accounts.js';
import tutors from './routes/tutors.js';
import bookings from './routes/bookings.js';
import teach from './routes/teach.js';
import admin from './routes/admin.js';
import analytics from './routes/analytics.js';

export function createApp(db) {
  const app = express();
  app.locals.db = db;
  if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);  // most hosts sit behind one proxy
  app.use(helmet());
  app.use(express.json({ limit: '50kb' }));
  app.use('/api/accounts', rateLimit({ windowMs: 60_000, limit: 30, message: { message: 'Too many tries. Wait a minute.' } }));

  app.use('/api/accounts', accounts(db));
  app.use('/api/tutors', tutors(db));
  app.use('/api/bookings', bookings(db));
  app.use('/api/teach', teach(db));
  app.use('/api/admin', admin(db));
  app.use('/api/analytics', analytics(db));
  app.use('/api', () => { throw new HttpError(404, 'No such address.'); });

  // In production the same server also serves the built website.
  const dist = path.join(ROOT, 'web/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('/{*any}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  app.use(errorHandler);
  return app;
}
