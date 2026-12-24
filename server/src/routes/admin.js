import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { hashPassword, requireRole } from '../auth.js';
import { HttpError } from '../errors.js';
import { cancelWithRefund } from '../payments.js';

const PAGE = 25;
const filters = z.object({
  search: z.string().trim().max(100).default(''),
  role: z.enum(['', 'student', 'tutor', 'analyst', 'admin']).default(''),
  status: z.enum(['', 'active', 'closed']).default(''),
  page: z.coerce.number().int().min(1).default(1),
});
const editBody = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(80),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')),
});

// Sessions that end when an account closes. A tutor's finished session that was never closed is included,
// because nobody else can close it. A student's is not: the tutor can still close it and be paid.
const OPEN = `status = 'confirmed' AND ((student_id = u.id AND starts_at > now()) OR tutor_id = u.id)`;

export default (db) => {
  const router = Router();
  router.use(requireRole('admin'));

  const log = (tx, req, userId, action) =>
    tx.query('INSERT INTO admin_actions (admin_id, user_id, action) VALUES ($1, $2, $3)', [req.user.id, userId, action]);

  async function target(tx, req) {
    const id = z.coerce.number().int().parse(req.params.id);
    const { rows: [user] } = await tx.query('SELECT id, role, active FROM users WHERE id = $1 FOR UPDATE', [id]);
    if (!user) throw new HttpError(404, 'We could not find that user.');
    if (user.role === 'admin') throw new HttpError(403, 'Admin accounts cannot be changed here.');
    return user;
  }

  async function endOpenSessions(tx, userId) {
    const { rows } = await tx.query(
      `SELECT b.id, b.price_cents, p.provider_ref FROM users u
       JOIN bookings b ON b.student_id = u.id OR b.tutor_id = u.id
       JOIN payments p ON p.booking_id = b.id AND p.kind = 'charge'
       WHERE u.id = $1 AND b.id IN (SELECT id FROM bookings WHERE ${OPEN})`, [userId]);
    for (const b of rows) await cancelWithRefund(tx, b);
    return rows.length;
  }

  router.get('/users', async (req, res) => {
    const f = filters.parse(req.query);
    const { rows } = await db.query(
      `SELECT u.id, u.name, u.email, u.role, u.active, u.created_at,
         (SELECT count(*)::int FROM bookings WHERE student_id = u.id OR tutor_id = u.id) AS bookings,
         (SELECT count(*)::int FROM bookings WHERE ${OPEN}) AS open_sessions,
         count(*) OVER ()::int AS total
       FROM users u
       WHERE ($1 = '' OR strpos(lower(u.name || ' ' || u.email), lower($1)) > 0)
         AND ($2 = '' OR u.role = $2)
         AND ($3 = '' OR u.active = ($3 = 'active'))
       ORDER BY u.created_at DESC, u.id DESC LIMIT ${PAGE} OFFSET $4`, [f.search, f.role, f.status, (f.page - 1) * PAGE]);
    res.json({ total: rows[0]?.total ?? 0, pageSize: PAGE, users: rows.map(({ total, ...u }) => u) });
  });

  router.patch('/users/:id', async (req, res) => {
    const b = editBody.parse(req.body);
    await db.transaction(async (tx) => {
      const user = await target(tx, req);
      const { rows } = await tx.query('SELECT 1 FROM users WHERE email = $1 AND id <> $2', [b.email, user.id]);
      if (rows.length) throw new HttpError(409, 'Another account already uses that email.');
      await tx.query('UPDATE users SET name = $2, email = $3 WHERE id = $1', [user.id, b.name, b.email]);
      await log(tx, req, user.id, 'edited');
    });
    res.json({ ok: true });
  });

  // Closing is reversible: the person cannot sign in, and a tutor disappears from search.
  router.post('/users/:id/active', async (req, res) => {
    const { active } = z.object({ active: z.boolean() }).parse(req.body);
    const refunded = await db.transaction(async (tx) => {
      const user = await target(tx, req);
      if (user.active === active) return 0;
      await tx.query('UPDATE users SET active = $2 WHERE id = $1', [user.id, active]);
      await log(tx, req, user.id, active ? 'reopened' : 'closed');
      return active ? 0 : endOpenSessions(tx, user.id);
    });
    res.json({ refunded });
  });

  // Deleting is permanent. With no bookings the row is removed. Otherwise the personal details are erased
  // and the bookings stay, because the other person's history and the money records depend on them.
  router.delete('/users/:id', async (req, res) => {
    const erased = await hashPassword(randomUUID());
    await db.transaction(async (tx) => {
      const { id } = await target(tx, req);
      await endOpenSessions(tx, id);
      const { rows: used } = await tx.query('SELECT 1 FROM bookings WHERE student_id = $1 OR tutor_id = $1 LIMIT 1', [id]);
      await tx.query('DELETE FROM availability WHERE tutor_id = $1', [id]);
      if (used.length) {
        await tx.query(`UPDATE users SET name = 'Deleted user', email = $2, password_hash = $3, active = false WHERE id = $1`,
          [id, `deleted-${id}@removed.invalid`, erased]);
        await tx.query(`UPDATE tutor_profiles SET headline = '', bio = '', meeting_url = NULL WHERE user_id = $1`, [id]);
        await tx.query(`UPDATE bookings SET notes = '' WHERE student_id = $1`, [id]);
        await tx.query(`UPDATE reviews SET comment = '' WHERE booking_id IN (SELECT id FROM bookings WHERE student_id = $1)`, [id]);
      } else {
        await tx.query('DELETE FROM tutor_courses WHERE tutor_id = $1', [id]);
        await tx.query('DELETE FROM tutor_profiles WHERE user_id = $1', [id]);
        await tx.query('DELETE FROM users WHERE id = $1', [id]);
      }
      await log(tx, req, id, 'deleted');
    });
    res.json({ ok: true });
  });

  return router;
};
