import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireRole } from '../auth.js';
import { FREE_CANCEL_HOURS } from '../config.js';
import { HttpError } from '../errors.js';
import { freeStarts } from '../openings.js';
import { cancelWithRefund, charge, quote } from '../payments.js';

const bookBody = z.object({
  tutorId: z.number().int(),
  courseId: z.number().int('Choose a course.'),
  startsAt: z.iso.datetime('Choose a start time.'),
  minutes: z.union([z.literal(30), z.literal(60), z.literal(90)], 'Choose 30, 60 or 90 minutes.'),
  notes: z.string().trim().max(500, 'Keep the note under 500 characters.').default(''),
});
const reviewBody = z.object({
  rating: z.number().int().min(1, 'Choose 1 to 5 stars.').max(5),
  comment: z.string().trim().max(500, 'Keep the review under 500 characters.').default(''),
});
const idOf = (req) => z.coerce.number().int().parse(req.params.id);

export default (db) => {
  const router = Router();
  router.use(requireRole('student'));

  router.get('/', async (req, res) => {
    const { rows } = await db.query(
      `SELECT b.id, b.starts_at, b.ends_at, b.status, b.price_cents, b.notes, b.meeting_url, b.tutor_id,
         t.name AS tutor, c.name AS course, rv.rating, (rf.id IS NOT NULL) AS refunded
       FROM bookings b JOIN users t ON t.id = b.tutor_id JOIN courses c ON c.id = b.course_id
       LEFT JOIN reviews rv ON rv.booking_id = b.id
       LEFT JOIN payments rf ON rf.booking_id = b.id AND rf.kind = 'refund'
       WHERE b.student_id = $1 ORDER BY b.starts_at DESC`, [req.user.id]);
    res.json(rows);
  });

  router.post('/', async (req, res) => {
    const b = bookBody.parse(req.body);
    const { rows } = await db.query(
      `SELECT p.hourly_rate_cents, p.meeting_url FROM tutor_profiles p
       JOIN tutor_courses tc ON tc.tutor_id = p.user_id AND tc.course_id = $2
       JOIN users u ON u.id = p.user_id AND u.active WHERE p.user_id = $1`,
      [b.tutorId, b.courseId]);
    if (!rows[0]) throw new HttpError(400, 'This tutor does not teach that course.');
    const starts = new Date(b.startsAt);
    if (!(await freeStarts(db, b.tutorId, b.minutes)).includes(starts.toISOString()))
      throw new HttpError(409, 'That time is no longer open. Pick another one.');

    // The price always comes from the server, never from the browser.
    const q = quote(rows[0].hourly_rate_cents, b.minutes);
    // Booking and payment succeed together or not at all.
    const booking = await db.transaction(async (tx) => {
      const { rows: [row] } = await tx.query(
        `INSERT INTO bookings (student_id, tutor_id, course_id, starts_at, ends_at, price_cents,
           platform_fee_cents, tutor_payout_cents, notes, meeting_url)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id, starts_at, ends_at, price_cents, meeting_url`,
        [req.user.id, b.tutorId, b.courseId, starts, new Date(+starts + b.minutes * 60_000), q.price_cents,
          q.platform_fee_cents, q.tutor_payout_cents, b.notes,
          rows[0].meeting_url || `https://meet.jit.si/tutor-scheduler-${randomUUID()}`]);
      const paid = await charge(q.price_cents);
      await tx.query(`INSERT INTO payments (booking_id, kind, amount_cents, provider_ref) VALUES ($1, 'charge', $2, $3)`,
        [row.id, q.price_cents, paid.ref]);
      return row;
    });
    res.status(201).json(booking);
  });

  router.post('/:id/cancel', async (req, res) => {
    const result = await db.transaction(async (tx) => {
      const { rows: [b] } = await tx.query(
        `SELECT b.*, p.provider_ref FROM bookings b JOIN payments p ON p.booking_id = b.id AND p.kind = 'charge'
         WHERE b.id = $1 AND b.student_id = $2 FOR UPDATE OF b`, [idOf(req), req.user.id]);
      if (!b) throw new HttpError(404, 'We could not find that session.');
      if (b.status !== 'confirmed' || b.starts_at <= new Date()) throw new HttpError(409, 'This session can no longer be cancelled.');
      const early = b.starts_at - Date.now() >= FREE_CANCEL_HOURS * 3_600_000;
      if (early) {
        await cancelWithRefund(tx, b);
      } else {
        await tx.query(`UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [b.id]);
        // Late cancellation: no refund, and the tutor is still paid for the held time.
        await tx.query('INSERT INTO payouts (booking_id, tutor_id, amount_cents) VALUES ($1, $2, $3)',
          [b.id, b.tutor_id, b.tutor_payout_cents]);
      }
      return { refunded: early };
    });
    res.json(result);
  });

  router.post('/:id/review', async (req, res) => {
    const r = reviewBody.parse(req.body);
    const { rows } = await db.query(
      `INSERT INTO reviews (booking_id, rating, comment)
       SELECT id, $3, $4 FROM bookings WHERE id = $1 AND student_id = $2 AND status = 'completed'
       RETURNING rating`, [idOf(req), req.user.id, r.rating, r.comment]);
    if (!rows[0]) throw new HttpError(409, 'You can review a session once it is completed.');
    res.status(201).json(rows[0]);
  });

  return router;
};
