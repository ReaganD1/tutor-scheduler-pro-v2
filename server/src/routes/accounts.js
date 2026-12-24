import { Router } from 'express';
import { z } from 'zod';
import { checkPassword, hashPassword, signToken } from '../auth.js';
import { HttpError } from '../errors.js';

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.'));
const signupBody = z.object({
  role: z.enum(['student', 'tutor'], 'Choose student or tutor.'),
  name: z.string().trim().min(2, 'Enter your name.').max(80),
  email,
  password: z.string().min(8, 'Use at least 8 characters for the password.').max(200),
});
const loginBody = z.object({ email, password: z.string().min(1, 'Enter your password.').max(200) });
const session = (u) => ({ token: signToken(u), user: { id: u.id, name: u.name, role: u.role } });

export default (db) => {
  const router = Router();

  router.post('/signup', async (req, res) => {
    const b = signupBody.parse(req.body);
    const hash = await hashPassword(b.password);
    const { rows: taken } = await db.query('SELECT 1 FROM users WHERE email = $1', [b.email]);
    if (taken.length) throw new HttpError(409, 'That email already has an account. Sign in instead.');
    const user = await db.transaction(async (tx) => {
      // New students are split at random between the two arms of the reminder experiment.
      const { rows } = await tx.query(
        `INSERT INTO users (role, name, email, password_hash, reminder_group)
         VALUES ($1, $2, $3, $4, CASE WHEN $1 = 'student'
           THEN CASE WHEN random() < 0.5 THEN 'reminder' ELSE 'control' END END)
         RETURNING id, name, role`, [b.role, b.name, b.email, hash]);
      if (b.role === 'tutor')
        await tx.query('INSERT INTO tutor_profiles (user_id, hourly_rate_cents) VALUES ($1, 3000)', [rows[0].id]);
      return rows[0];
    });
    res.status(201).json(session(user));
  });

  router.post('/login', async (req, res) => {
    const b = loginBody.parse(req.body);
    const { rows } = await db.query('SELECT * FROM users WHERE email = $1', [b.email]);
    if (!rows[0] || !(await checkPassword(b.password, rows[0].password_hash)))
      throw new HttpError(401, 'That email and password do not match.');
    if (!rows[0].active) throw new HttpError(403, 'This account is closed.');
    res.json(session(rows[0]));
  });

  return router;
};
