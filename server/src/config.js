import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const TZ = 'America/New_York';
export const PLATFORM_FEE = 0.2;          // the site keeps 20%, the tutor gets 80%
export const FREE_CANCEL_HOURS = 24;      // full refund up to 24 hours before the session
export const PORT = Number(process.env.PORT) || 3001;
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data', 'pg');

if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production')
  throw new Error('Set JWT_SECRET before running in production.');
// Without a secret, local runs get a fresh random one, so sign-ins end when the server restarts.
export const JWT_SECRET = process.env.JWT_SECRET || randomBytes(32).toString('hex');
