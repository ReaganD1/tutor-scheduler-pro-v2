import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../auth.js';
import { HttpError } from '../errors.js';

const profileBody = z.object({
  headline: z.string().trim().min(5, 'Write a short headline.').max(100),
  bio: z.string().trim().max(1000).default(''),
  hourlyRate: z.number().min(15, 'The rate must be $15 to $150 an hour.').max(150, 'The rate must be $15 to $150 an hour.'),
  meetingUrl: z.union([z.literal(''), z.url({ protocol: /^https$/, error: 'Use a full https:// meeting link.' })]).default(''),
  courseIds: z.array(z.number().int()).min(1, 'Choose at least one course.').max(20),
});
const blockBody = z.object({
  startsAt: z.iso.datetime('Choose a start time.'),
  endsAt: z.iso.datetime('Choose an end time.'),
}).refine((b) => new Date(b.startsAt) > new Date(), 'Choose a time in the future.')
  .refine((b) => new Date(b.endsAt) - new Date(b.startsAt) >= 30 * 60_000, 'Open at least 30 minutes.')
  .refine((b) => new Date(b.endsAt) - new Date(b.startsAt) <= 12 * 3_600_000, 'Open at most 12 hours at a time.');
const idOf = (req) => z.coerce.number().int().parse(req.params.id);

export default (db) => {
  const router = Router();
  router.use(requireRole('tutor'));

  router.get('/', async (req, res) => {
    const id = req.user.id;
    const { rows: [profile] } = await db.query(
      `SELECT p.headline, p.bio, p.hourly_rate_cents, COALESCE(p.meeting_url, '') AS meeting_url,
         COALESCE((SELECT json_agg(course_id) FROM tutor_courses WHERE tutor_id = p.user_id), '[]'::json) AS course_ids
       FROM tutor_profiles p WHERE user_id = $1`, [id]);
    const { rows: sessions } = await db.query(
      `SELECT b.id, b.starts_at, b.ends_at, b.status, b.notes, b.meeting_url, b.price_cents, b.tutor_payout_cents,
         u.name AS student, c.name AS course
       FROM bookings b JOIN users u ON u.id = b.student_id JOIN courses c ON c.id = b.course_id
       WHERE b.tutor_id = $1 AND b.status = 'confirmed' ORDER BY b.starts_at`, [id]);
    const { rows: blocks } = await db.query(
      `SELECT a.id, a.starts_at, a.ends_at, EXISTS (SELECT 1 FROM bookings b WHERE b.tutor_id = a.tutor_id
         AND b.status <> 'cancelled' AND b.starts_at < a.ends_at AND b.ends_at > a.starts_at) AS booked
       FROM availability a WHERE a.tutor_id = $1 AND a.ends_at > now() ORDER BY a.starts_at LIMIT 40`, [id]);
    const { rows: earnings } = await db.query(
      `SELECT to_char(date_trunc('month', p.created_at AT TIME ZONE 'America/New_York'), 'YYYY-MM') AS month,
         sum(b.price_cents)::int AS paid_cents, sum(b.platform_fee_cents)::int AS fee_cents, sum(p.amount_cents)::int AS earned_cents
       FROM payouts p JOIN bookings b ON b.id = p.booking_id WHERE p.tutor_id = $1 GROUP BY 1 ORDER BY 1 DESC LIMIT 6`, [id]);
    res.json({ profile, sessions, blocks, earnings });
  });

  router.put('/profile', async (req, res) => {
    const p = profileBody.parse(req.body);
    await db.transaction(async (tx) => {
      await tx.query(`UPDATE tutor_profiles SET headline = $2, bio = $3, hourly_rate_cents = $4, meeting_url = NULLIF($5, '')
        WHERE user_id = $1`, [req.user.id, p.headline, p.bio, Math.round(p.hourlyRate * 100), p.meetingUrl]);
      await tx.query('DELETE FROM tutor_courses WHERE tutor_id = $1', [req.user.id]);
      await tx.query('INSERT INTO tutor_courses SELECT $1, id FROM courses WHERE id = ANY($2::int[])', [req.user.id, p.courseIds]);
    });
    res.json({ ok: true });
  });

  router.post('/availability', async (req, res) => {
    const b = blockBody.parse(req.body);
    const { rows } = await db.query(
      'INSERT INTO availability (tutor_id, starts_at, ends_at) VALUES ($1, $2, $3) RETURNING id', [req.user.id, b.startsAt, b.endsAt]);
    res.status(201).json(rows[0]);
  });

  router.delete('/availability/:id', async (req, res) => {
    const { rows } = await db.query('DELETE FROM availability WHERE id = $1 AND tutor_id = $2 RETURNING id', [idOf(req), req.user.id]);
    if (!rows[0]) throw new HttpError(404, 'We could not find that time.');
    res.json({ ok: true });
  });

  // After the session the tutor records what happened. Either way the held time is paid.
  router.post('/sessions/:id/finish', async (req, res) => {
    const { outcome } = z.object({ outcome: z.enum(['completed', 'no_show']) }).parse(req.body);
    await db.transaction(async (tx) => {
      const { rows: [b] } = await tx.query(
        `UPDATE bookings SET status = $3 WHERE id = $1 AND tutor_id = $2 AND status = 'confirmed' AND ends_at <= now()
         RETURNING id, tutor_payout_cents`, [idOf(req), req.user.id, outcome]);
      if (!b) throw new HttpError(409, 'You can close a session once it has ended.');
      await tx.query('INSERT INTO payouts (booking_id, tutor_id, amount_cents) VALUES ($1, $2, $3)',
        [b.id, req.user.id, b.tutor_payout_cents]);
    });
    res.json({ ok: true });
  });

  return router;
};
