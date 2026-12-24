import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from './config.js';
import { HttpError } from './errors.js';

const scrypt = promisify(scryptCb);

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${(await scrypt(password, salt, 64)).toString('hex')}`;
}

export async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(Buffer.from(hash, 'hex'), await scrypt(password, salt, 64));
}

export const signToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '24h' });

// Use on a route as requireRole('student'). Any signed-in role is fine when none is given.
export const requireRole = (...roles) => async (req, _res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  try {
    req.user = jwt.verify(token ?? '', JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Sign in to continue.');
  }
  // Ask the database too, so a closed account loses access at once instead of when its token runs out.
  const { rows } = await req.app.locals.db.query('SELECT role FROM users WHERE id = $1 AND active', [req.user.id]);
  if (!rows[0]) throw new HttpError(401, 'This account is closed.');
  req.user.role = rows[0].role;
  if (roles.length && !roles.includes(req.user.role))
    throw new HttpError(403, `This page is for ${roles.join(' or ')} accounts.`);
  next();
};
