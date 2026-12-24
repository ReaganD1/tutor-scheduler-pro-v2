// Runs every SQL file on a clean copy of the 2026 data and writes the results as CSV.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { openDb } from './db.js';
import { queryNames, runQuery } from './queries.js';
import { seed } from './seed.js';

const cell = (v) => {
  const s = v === null ? '' : v instanceof Date ? v.toISOString() : String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const write = (file, rows) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, [Object.keys(rows[0]), ...rows.map(Object.values)].map((r) => r.map(cell).join(',')).join('\n') + '\n');
  console.log(`${path.relative(ROOT, file)}: ${rows.length} rows`);
};

const db = await openDb();
await seed(db, { live: false });
for (const name of queryNames) write(path.join(ROOT, 'analytics/results', `${name}.csv`), await runQuery(db, name));
const raw = async (file, sql) => write(path.join(ROOT, 'analytics/data', file), (await db.query(sql)).rows);
await raw('bookings.csv', `SELECT booking_id, student_id, tutor_id, subject, course, booked_at, starts_at, hours::float, round(lead_days, 3)::float AS lead_days,
  status, price_cents, refund_cents, fee_kept_cents, tutor_share_cents, rating, channel, reminder_group, student_booking_no FROM booking_facts ORDER BY booking_id`);
await raw('searches.csv', `SELECT q.id AS search_id, q.searched_at, s.name AS subject, q.wanted_at, q.results_count FROM searches q JOIN subjects s ON s.id = q.subject_id ORDER BY q.id`);
await db.close();
