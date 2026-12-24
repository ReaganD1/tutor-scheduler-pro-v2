// Demo data. Everything here is invented: a small simulation of one year of a tutoring site.
// docs/simulation.md lists each rule. The random generator is seeded, so 2026 always comes out the same.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hashPassword } from './auth.js';
import { DATA_DIR, FREE_CANCEL_HOURS, TZ } from './config.js';
import { openDb } from './db.js';
import { quote } from './payments.js';

export const DEMO_PASSWORD = 'demo-password';
const DOMAIN = 'demo.example.com';
const HOUR = 3_600_000, DAY = 24 * HOUR;
const START = Date.UTC(2026, 0, 5), END = Date.UTC(2026, 11, 21);

const SUBJECTS = {
  'Math': ['Calculus 1', 'Calculus 2', 'Calculus 3', 'Linear Algebra'],
  'English': ['English 101', 'English 102', 'Literature'],
  'Science': ['Chemistry', 'Biology', 'Physics', 'Astronomy'],
  'History': ['American History', 'Modern Europe', 'Ancient Civilizations', 'Government'],
  'Foreign Language': ['Chinese', 'Spanish', 'Latin', 'French'],
};
const NAMES = Object.keys(SUBJECTS);
const DEMAND = [0.38, 0.15, 0.24, 0.08, 0.15];           // share of students per subject
const SUPPLY = [14, 15, 10, 9, 12];                      // tutors per subject
const EVENING_SHARE = [0.2, 0.55, 0.22, 0.5, 0.5];       // how often a tutor's block is in the evening
const BASE_RATE = [40, 29, 38, 27, 31];
const SEASON = [0.6, 1.0, 1.2, 1.3, 1.1, 0.4, 0.35, 0.5, 1.2, 1.5, 1.4, 0.7];
const HOURS = { 9: .3, 10: .4, 11: .4, 12: .5, 13: .6, 14: .7, 15: 1, 16: 1.2, 17: 1.6, 18: 2.1, 19: 2.2, 20: 1.8 };
const CHANNELS = { 'Google search': .34, 'Campus flyer': .27, 'Instagram': .22, 'Referral': .17 };
const FIRST = 'Amina Ben Carla Dev Elena Farid Grace Hugo Imani Jonah Kavya Liam Mei Nadia Omar Priya Quinn Rosa Samir Tara Uma Victor Wendy Xavier Yusuf Zoe Anika Bruno Chloe Diego'.split(' ');
const LAST = 'Ahmed Brooks Chen Diaz Evans Flores Gupta Haddad Ito Jackson Khan Lopez Miller Nguyen Okafor Patel Quiroz Rahman Silva Torres Usman Vega Wong Young Zhang'.split(' ');
const COMMENTS = {
  5: ['Explained it three different ways until it clicked.', 'I finally understand the homework.', 'Patient and very clear.', 'We worked through my actual exam review.'],
  4: ['Good session, would book again.', 'Helpful examples, a little fast at the end.', 'Clear notes to take away.'],
  3: ['Fine, but we ran out of time.', 'Knows the material, pace was too quick for me.'],
  2: ['Started late and we did not finish.', 'Not what I needed help with.'],
  1: ['The session did not help me.'],
};

function randomizer(seed) {                               // mulberry32
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = (mean, sd) => mean + sd * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const pick = (list) => list[Math.floor(next() * list.length)];
  const weighted = (weights) => {
    let r = next() * weights.reduce((x, y) => x + y, 0);
    for (let i = 0; i < weights.length; i++) if ((r -= weights[i]) < 0) return i;
    return weights.length - 1;
  };
  return { next, normal, pick, weighted, chance: (p) => next() < p };
}

const nyFormat = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric' });
function nyParts(ms) {
  const p = Object.fromEntries(nyFormat.formatToParts(ms).map((x) => [x.type, +x.value]));
  return { y: p.year, m: p.month - 1, d: p.day, h: p.hour, weekday: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() };
}
function nyTime(y, m, d, hour) {                          // New York wall clock -> UTC milliseconds
  const guess = Date.UTC(y, m, d, hour);
  const p = nyParts(guess);
  return guess + (guess - Date.UTC(p.y, p.m, p.d, p.h));
}

// 60 tutors, each with fixed weekly blocks of open time.
function makeTutors() {
  const r = randomizer(11);
  const list = [];
  SUPPLY.forEach((count, s) => {
    for (let i = 0; i < count; i++) {
      const week = {};
      for (const day of [0, 1, 2, 3, 4, 5, 6]) {
        if (!r.chance(day === 0 || day === 6 ? 0.35 : 0.5)) continue;
        week[day] = r.chance(EVENING_SHARE[s]) ? [17, 21] : r.chance(0.35) ? [9, 13] : [13, 17];
      }
      const id = list.length + 1;
      const all = SUBJECTS[NAMES[s]].map((_, k) => k);
      const courses = all.filter(() => r.chance(0.6));
      list.push({
        id, subject: s, week, name: `${FIRST[(id * 7) % FIRST.length]} ${LAST[(id * 11) % LAST.length]}`,
        courses: courses.length ? courses : [r.pick(all)],
        quality: Math.min(4.9, Math.max(3.3, r.normal(4.35, 0.35))),
        rate: Math.min(50, Math.max(20, Math.round(r.normal(BASE_RATE[s], 5)))),
      });
    }
  });
  return list;
}

function simulateYear(tutors) {
  const r = randomizer(2026);
  const courseId = (s, k) => NAMES.slice(0, s).reduce((n, x) => n + SUBJECTS[x].length, 0) + k + 1;
  const students = [], bookings = [], searches = [];
  const busy = new Set();                                 // "tutor|half hour" and "student|half hour"

  // Sign-ups: follow the school year, with steady growth.
  const days = Math.round((END - START) / DAY);
  const signupWeight = Array.from({ length: days }, (_, d) => SEASON[new Date(START + d * DAY).getUTCMonth()] * (1 + 0.6 * d / days));
  for (let i = 0; i < 1300; i++) {
    const joined = START + r.weighted(signupWeight) * DAY + (13 + r.next() * 10) * HOUR;
    students.push({
      id: 1000 + i, joined, subject: r.weighted(DEMAND), arm: r.chance(0.5) ? 'reminder' : 'control',
      channel: Object.keys(CHANNELS)[r.weighted(Object.values(CHANNELS))], sessions: 0, tutor: null,
    });
  }

  const queue = students.map((s) => ({ t: s.joined + r.next() * 2 * DAY, s, tries: 0 })).sort((a, b) => a.t - b.t);
  const push = (e) => {                                   // keep the queue in time order
    let lo = 0, hi = queue.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; queue[mid].t <= e.t ? (lo = mid + 1) : (hi = mid); }
    queue.splice(lo, 0, e);
  };
  const later = (s, from, keep) => {                      // does the student come back, and when?
    if (!r.chance(keep)) return;
    const season = SEASON[new Date(from).getUTCMonth()];
    push({ t: from + (1 + r.next() * 9 / Math.max(0.5, season)) * DAY, s, tries: 0 });
  };

  while (queue.length) {
    const { t, s, tries } = queue.shift();
    if (t >= END) continue;
    const lead = Math.min(21, 0.4 + Math.exp(r.normal(1.05, 0.85)));
    const day = nyParts(t + lead * DAY);
    const hour = +Object.keys(HOURS)[r.weighted(Object.values(HOURS))];
    const starts = nyTime(day.y, day.m, day.d, hour);
    if (starts >= END || starts <= t + HOUR) { if (starts < END) push({ t: t + 3 * HOUR, s, tries }); continue; }
    const minutes = [30, 60, 90][r.weighted([.15, .65, .2])];
    const slots = Array.from({ length: minutes / 30 }, (_, k) => starts + k * HOUR / 2);

    const free = tutors.filter((x) => x.subject === s.subject && x.week[day.weekday]
      && hour >= x.week[day.weekday][0] && hour + minutes / 60 <= x.week[day.weekday][1]
      && slots.every((q) => !busy.has(`${x.id}|${q}`)));
    searches.push([searches.length + 1, t, s.subject + 1, starts, free.length]);
    if (!free.length) {
      if (tries < 2 && r.chance(0.55)) push({ t: t + r.next() * HOUR / 2, s, tries: tries + 1 });  // try another time
      else later(s, t, 0.45);
      continue;
    }
    if (slots.some((q) => busy.has(`s${s.id}|${q}`))) { push({ t: t + HOUR, s, tries }); continue; }

    const tutor = free.includes(s.tutor) && r.chance(0.8) ? s.tutor : free[r.weighted(free.map((x) => (x.quality - 3) ** 2))];
    slots.forEach((q) => { busy.add(`${tutor.id}|${q}`); busy.add(`s${s.id}|${q}`); });
    const first = s.sessions === 0;
    const b = {
      id: bookings.length + 1, student: s.id, tutor: tutor.id, course: courseId(s.subject, r.pick(tutor.courses)),
      booked: t, starts, ends: starts + minutes * 60_000, ...quote(tutor.rate * 100, minutes),
      status: 'completed', cancelled: null, refunded: false, rating: null, comment: '',
    };
    const leadDays = (starts - t) / DAY;
    if (r.chance(1 / (1 + Math.exp(3.0 - 0.16 * leadDays)))) {           // longer wait -> more cancellations
      b.status = 'cancelled';
      b.cancelled = t + r.next() * (starts - t);
      b.refunded = starts - b.cancelled >= FREE_CANCEL_HOURS * HOUR;
      later(s, starts, 0.68);
    } else if (r.chance((s.arm === 'reminder' ? 0.07 : 0.115) + (first ? 0.03 : 0))) {
      b.status = 'no_show';
      later(s, starts, 0.6);
    } else {
      const felt = Math.min(5, Math.max(1, Math.round(r.normal(tutor.quality, 0.8))));
      if (r.chance(0.62)) { b.rating = felt; if (r.chance(0.5)) b.comment = r.pick(COMMENTS[felt]); }
      s.sessions++;
      s.tutor = tutor;
      later(s, b.ends, (felt === 5 ? 0.86 : felt === 4 ? 0.8 : 0.56) + (s.channel === 'Referral' ? 0.04 : 0));
    }
    bookings.push(b);
  }
  return { students, bookings, searches };
}

async function insert(db, table, columns, rows) {
  const names = Object.keys(columns);
  for (let i = 0; i < rows.length; i += 2000) {
    const json = JSON.stringify(rows.slice(i, i + 2000).map((row) => Object.fromEntries(names.map((n, k) => [n, row[k]]))));
    await db.query(`INSERT INTO ${table} (${names.join(', ')})
      SELECT ${names.join(', ')} FROM json_to_recordset($1::json) AS t(${names.map((n) => `${n} ${columns[n]}`).join(', ')})`, [json]);
  }
}
const iso = (ms) => (ms === null ? null : new Date(ms).toISOString());

export async function seed(db, { live = true } = {}) {
  const tutors = makeTutors();
  const { students, bookings, searches } = simulateYear(tutors);
  const hash = await hashPassword(DEMO_PASSWORD);
  const person = (n) => `${FIRST[(n * 13) % FIRST.length]} ${LAST[(n * 17 + Math.floor(n / 25)) % LAST.length]}`;

  // The demo sign-ins are the busiest student and that student's most frequent tutor.
  const done = bookings.filter((b) => b.status === 'completed');
  const top = (key, list) => +Object.entries(Object.groupBy(list, (b) => b[key])).sort((a, b) => b[1].length - a[1].length)[0][0];
  const demoStudent = top('student', done);
  const demoTutor = top('tutor', done.filter((b) => b.student === demoStudent));

  await db.transaction(async (tx) => {
    await insert(tx, 'users', { id: 'int', role: 'text', name: 'text', email: 'text', password_hash: 'text', channel: 'text', reminder_group: 'text', created_at: 'timestamptz' }, [
      [900, 'analyst', 'Demo Analyst', `analyst@${DOMAIN}`, hash, 'direct', null, iso(START)],
      ...tutors.map((t) => [t.id, 'tutor', t.name, t.id === demoTutor ? `tutor@${DOMAIN}` : `tutor${t.id}@${DOMAIN}`, hash, 'direct', null, iso(START)]),
      ...students.map((s) => [s.id, 'student', person(s.id), s.id === demoStudent ? `student@${DOMAIN}` : `student${s.id}@${DOMAIN}`, hash, s.channel, s.arm, iso(s.joined)]),
    ]);
    await insert(tx, 'subjects', { id: 'int', name: 'text' }, NAMES.map((n, i) => [i + 1, n]));
    let c = 0;
    await insert(tx, 'courses', { id: 'int', subject_id: 'int', name: 'text' }, NAMES.flatMap((n, i) => SUBJECTS[n].map((x) => [++c, i + 1, x])));
    await insert(tx, 'tutor_profiles', { user_id: 'int', headline: 'text', bio: 'text', hourly_rate_cents: 'int' }, tutors.map((t) => {
      const list = t.courses.map((k) => SUBJECTS[NAMES[t.subject]][k]);
      return [t.id, `${list[0]}${list[1] ? ` and ${list[1]}` : ''}, one step at a time`,
        `I tutor ${list.join(', ')}. Send me the problem set or reading you are stuck on when you book, and we will start there.`, t.rate * 100];
    }));
    const offset = NAMES.map((_, s) => NAMES.slice(0, s).reduce((n, x) => n + SUBJECTS[x].length, 0));
    await insert(tx, 'tutor_courses', { tutor_id: 'int', course_id: 'int' }, tutors.flatMap((t) => t.courses.map((k) => [t.id, offset[t.subject] + k + 1])));
    await insert(tx, 'bookings', { id: 'int', student_id: 'int', tutor_id: 'int', course_id: 'int', starts_at: 'timestamptz', ends_at: 'timestamptz', price_cents: 'int', platform_fee_cents: 'int', tutor_payout_cents: 'int', status: 'text', meeting_url: 'text', booked_at: 'timestamptz', cancelled_at: 'timestamptz' },
      bookings.map((b) => [b.id, b.student, b.tutor, b.course, iso(b.starts), iso(b.ends), b.price_cents, b.platform_fee_cents, b.tutor_payout_cents, b.status, `https://meet.jit.si/tutor-scheduler-demo-${b.id}`, iso(b.booked), iso(b.cancelled)]));
    const pay = { booking_id: 'int', kind: 'text', amount_cents: 'int', provider_ref: 'text', created_at: 'timestamptz' };
    await insert(tx, 'payments', pay, bookings.map((b) => [b.id, 'charge', b.price_cents, `demo_ch_${b.id}`, iso(b.booked)]));
    await insert(tx, 'payments', pay, bookings.filter((b) => b.refunded).map((b) => [b.id, 'refund', -b.price_cents, `demo_re_${b.id}`, iso(b.cancelled)]));
    await insert(tx, 'payouts', { booking_id: 'int', tutor_id: 'int', amount_cents: 'int', created_at: 'timestamptz' },
      bookings.filter((b) => !b.refunded).map((b) => [b.id, b.tutor, b.tutor_payout_cents, iso(b.ends)]));
    await insert(tx, 'reviews', { booking_id: 'int', rating: 'int', comment: 'text', created_at: 'timestamptz' },
      bookings.filter((b) => b.rating).map((b) => [b.id, b.rating, b.comment, iso(b.ends + 2 * HOUR)]));
    await insert(tx, 'searches', { id: 'int', searched_at: 'timestamptz', subject_id: 'int', wanted_at: 'timestamptz', results_count: 'int' },
      searches.map(([id, t, s, w, n]) => [id, iso(t), s, iso(w), n]));
    for (const table of ['users', 'bookings', 'searches'])
      await tx.query(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), (SELECT max(id) FROM ${table}) + 1000)`);
  });
  if (live) await addLiveSessions(db, demoStudent, demoTutor);
  return { students: students.length, bookings: bookings.length, searches: searches.length };
}

// A few sessions around today, so the demo sign-ins have something to join, cancel and close.
async function addLiveSessions(db, student, tutor) {
  const { rows: [t] } = await db.query(`SELECT p.hourly_rate_cents, min(tc.course_id) AS course FROM tutor_profiles p
    JOIN tutor_courses tc ON tc.tutor_id = p.user_id WHERE p.user_id = $1 GROUP BY p.user_id`, [tutor]);
  const now = nyParts(Date.now());
  const q = quote(t.hourly_rate_cents, 60);
  for (const dayOffset of [-1, 1, 4]) {
    const starts = nyTime(now.y, now.m, now.d + dayOffset, 12);
    const { rows: [b] } = await db.query(
      `INSERT INTO bookings (student_id, tutor_id, course_id, starts_at, ends_at, price_cents, platform_fee_cents, tutor_payout_cents, notes, meeting_url, booked_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Going over last week''s work', $9, $10) RETURNING id`,
      [student, tutor, t.course, iso(starts), iso(starts + HOUR), q.price_cents, q.platform_fee_cents, q.tutor_payout_cents,
        `https://meet.jit.si/tutor-scheduler-demo-live-${dayOffset + 1}`, iso(Math.min(Date.now(), starts) - 3 * DAY)]);
    await db.query(`INSERT INTO payments (booking_id, kind, amount_cents, provider_ref) VALUES ($1, 'charge', $2, $3)`, [b.id, q.price_cents, `demo_ch_live_${b.id}`]);
  }
}

// Demo tutors keep their weekly hours open for the next two weeks. Runs at every start.
export async function openUpcomingTimes(db) {
  const now = nyParts(Date.now());
  const rows = [];
  for (const t of makeTutors())
    for (let d = 0; d <= 14; d++) {
      const day = new Date(Date.UTC(now.y, now.m, now.d + d));
      const block = t.week[day.getUTCDay()];
      if (!block) continue;
      const [from, to] = block.map((h) => nyTime(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h));
      if (from > Date.now()) rows.push([t.id, iso(from), iso(to)]);
    }
  for (const row of rows)
    await db.query(`INSERT INTO availability (tutor_id, starts_at, ends_at)
      SELECT $1, $2, $3 WHERE EXISTS (SELECT 1 FROM users WHERE id = $1 AND email LIKE '%@${DOMAIN}')
      ON CONFLICT DO NOTHING`, row);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  const db = await openDb(DATA_DIR);
  console.log('Demo data added:', await seed(db));
  await db.close();
}
