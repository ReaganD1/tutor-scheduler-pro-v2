import { Router } from 'express';
import { z } from 'zod';
import { TZ } from '../config.js';
import { HttpError } from '../errors.js';
import { freeStarts } from '../openings.js';

const optional = (schema) => z.preprocess((v) => (v === '' ? undefined : v), schema.optional());
const filters = z.object({
  subject: optional(z.coerce.number().int()),
  course: optional(z.coerce.number().int()),
  day: optional(z.iso.date()),
  part: optional(z.enum(['morning', 'afternoon', 'evening'])),
  maxRate: optional(z.coerce.number().positive()),
});

const PARTS = { morning: ['06:00', '12:00'], afternoon: ['12:00', '17:00'], evening: ['17:00', '23:59'] };

export default (db) => {
  const router = Router();

  router.get('/subjects', async (_req, res) => {
    const { rows } = await db.query(
      `SELECT s.id, s.name, json_agg(json_build_object('id', c.id, 'name', c.name) ORDER BY c.id) AS courses
       FROM subjects s JOIN courses c ON c.subject_id = s.id GROUP BY s.id ORDER BY s.id`);
    res.json(rows);
  });

  // Tutors with open time per subject for each of the next 7 days: the timetable on the home page.
  router.get('/timetable', async (_req, res) => {
    const { rows } = await db.query(
      `WITH days AS (
         SELECT (now() AT TIME ZONE '${TZ}')::date + g AS day FROM generate_series(0, 6) g
       ), open AS (
         SELECT DISTINCT a.tutor_id, (a.starts_at AT TIME ZONE '${TZ}')::date AS day
         FROM availability a JOIN users u ON u.id = a.tutor_id AND u.active
         WHERE a.starts_at > now() AND NOT EXISTS (
           SELECT 1 FROM bookings b WHERE b.tutor_id = a.tutor_id AND b.status <> 'cancelled'
             AND b.starts_at <= a.starts_at AND b.ends_at >= a.ends_at)
       ), teaches AS (
         SELECT DISTINCT tc.tutor_id, c.subject_id FROM tutor_courses tc JOIN courses c ON c.id = tc.course_id
       )
       SELECT s.id AS subject_id, s.name AS subject, d.day::text AS day, count(o.tutor_id)::int AS tutors
       FROM subjects s CROSS JOIN days d
       LEFT JOIN teaches t ON t.subject_id = s.id
       LEFT JOIN open o ON o.tutor_id = t.tutor_id AND o.day = d.day
       GROUP BY s.id, d.day ORDER BY s.id, d.day`);
    res.json(rows);
  });

  router.get('/', async (req, res) => {
    const f = filters.parse(req.query);
    const { rows } = await db.query(
      `SELECT u.id, u.name, p.headline, p.hourly_rate_cents,
         (SELECT json_agg(c.name ORDER BY c.id) FROM tutor_courses tc JOIN courses c ON c.id = tc.course_id
           WHERE tc.tutor_id = u.id) AS courses,
         r.rating, COALESCE(r.reviews, 0)::int AS reviews, n.next_open
       FROM users u
       JOIN tutor_profiles p ON p.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT round(avg(rv.rating), 1)::float AS rating, count(*) AS reviews
         FROM bookings b JOIN reviews rv ON rv.booking_id = b.id WHERE b.tutor_id = u.id) r ON true
       LEFT JOIN LATERAL (
         SELECT min(a.starts_at) AS next_open FROM availability a
         WHERE a.tutor_id = u.id AND a.starts_at > now()
           AND ($3::date IS NULL OR (a.starts_at AT TIME ZONE '${TZ}')::date = $3::date)
           AND ($5::time IS NULL OR ((a.starts_at AT TIME ZONE '${TZ}')::time < $6::time
             AND (a.ends_at AT TIME ZONE '${TZ}')::time > $5::time))
           AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.tutor_id = u.id AND b.status <> 'cancelled'
             AND b.starts_at <= a.starts_at AND b.ends_at >= a.ends_at)) n ON true
       WHERE u.active AND n.next_open IS NOT NULL
         AND EXISTS (SELECT 1 FROM tutor_courses tc JOIN courses c ON c.id = tc.course_id
           WHERE tc.tutor_id = u.id AND ($1::int IS NULL OR c.subject_id = $1) AND ($2::int IS NULL OR c.id = $2))
         AND ($4::int IS NULL OR p.hourly_rate_cents <= $4)
       ORDER BY r.rating DESC NULLS LAST, r.reviews DESC, u.id
       LIMIT 40`,
      [f.subject ?? null, f.course ?? null, f.day ?? null, f.maxRate ? Math.round(f.maxRate * 100) : null,
        PARTS[f.part]?.[0] ?? null, PARTS[f.part]?.[1] ?? null]);

    // Keep the search, found or not. Searches with no result show where tutors are missing.
    if (f.subject && f.day && f.part)
      await db.query(
        `INSERT INTO searches (subject_id, wanted_at, results_count)
         SELECT id, ($2::date + $4::time) AT TIME ZONE '${TZ}', $3 FROM subjects WHERE id = $1`,
        [f.subject, f.day, rows.length, { morning: '10:00', afternoon: '14:00', evening: '19:00' }[f.part]]);
    res.json(rows);
  });

  router.get('/:id', async (req, res) => {
    const id = z.coerce.number().int().parse(req.params.id);
    const { rows } = await db.query(
      `SELECT u.id, u.name, p.headline, p.bio, p.hourly_rate_cents,
         (SELECT json_agg(json_build_object('id', c.id, 'name', c.name) ORDER BY c.id)
            FROM tutor_courses tc JOIN courses c ON c.id = tc.course_id WHERE tc.tutor_id = u.id) AS courses,
         (SELECT count(*)::int FROM bookings b WHERE b.tutor_id = u.id AND b.status = 'completed') AS sessions,
         (SELECT round(avg(rv.rating), 1)::float FROM bookings b JOIN reviews rv ON rv.booking_id = b.id
            WHERE b.tutor_id = u.id) AS rating
       FROM users u JOIN tutor_profiles p ON p.user_id = u.id WHERE u.id = $1 AND u.active`, [id]);
    if (!rows[0]) throw new HttpError(404, 'We could not find that tutor.');
    const { rows: reviews } = await db.query(
      `SELECT rv.rating, rv.comment, c.name AS course, rv.created_at
       FROM reviews rv JOIN bookings b ON b.id = rv.booking_id JOIN courses c ON c.id = b.course_id
       WHERE b.tutor_id = $1 AND rv.comment <> '' ORDER BY rv.created_at DESC LIMIT 5`, [id]);
    res.json({ ...rows[0], courses: rows[0].courses ?? [], reviews });
  });

  router.get('/:id/openings', async (req, res) => {
    const id = z.coerce.number().int().parse(req.params.id);
    const minutes = z.coerce.number().pipe(z.union([z.literal(30), z.literal(60), z.literal(90)])).parse(req.query.minutes ?? 60);
    res.json(await freeStarts(db, id, minutes));
  });

  return router;
};
