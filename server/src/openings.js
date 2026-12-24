// Free start times = 30-minute steps inside availability blocks, minus what is already booked.
const STEP = 30 * 60_000;

export async function freeStarts(db, tutorId, minutes, now = new Date()) {
  const { rows: blocks } = await db.query(
    `SELECT starts_at, ends_at FROM availability
     WHERE tutor_id = $1 AND ends_at > $2 AND starts_at < $2::timestamptz + interval '14 days'
     ORDER BY starts_at`, [tutorId, now]);
  const { rows: busy } = await db.query(
    `SELECT starts_at, ends_at FROM bookings
     WHERE tutor_id = $1 AND status <> 'cancelled' AND ends_at > $2`, [tutorId, now]);
  const out = [];
  for (const block of blocks) {
    for (let t = +block.starts_at; t + minutes * 60_000 <= +block.ends_at; t += STEP) {
      const end = t + minutes * 60_000;
      if (t > +now && !busy.some((b) => t < +b.ends_at && end > +b.starts_at)) out.push(new Date(t).toISOString());
    }
  }
  return out;
}
