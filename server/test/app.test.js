import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import ExcelJS from 'exceljs';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';
import { queryNames, runQuery } from '../src/queries.js';
import { DEMO_PASSWORD, openUpcomingTimes, seed } from '../src/seed.js';

let db, server, base, student, analyst;

async function call(method, url, { token, body } = {}) {
  const res = await fetch(base + url, {
    method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
  });
  return { status: res.status, body: await res.json() };
}
const login = async (who) => (await call('POST', '/accounts/login', { body: { email: `${who}@demo.example.com`, password: DEMO_PASSWORD } })).body.token;
const signup = async (role, email) => (await call('POST', '/accounts/signup', { body: { role, name: 'Test Person', email, password: 'long-enough' } })).body.token;
async function firstOpening(minutes = 60, skip = 0) {
  const tutor = (await call('GET', '/tutors?subject=1')).body[skip];
  const profile = (await call('GET', `/tutors/${tutor.id}`)).body;
  const openings = (await call('GET', `/tutors/${tutor.id}/openings?minutes=${minutes}`)).body;
  return { tutor: profile, openings, body: { tutorId: tutor.id, courseId: profile.courses[0].id, startsAt: openings.at(-1), minutes } };
}

before(async () => {
  db = await openDb();
  await seed(db);
  await openUpcomingTimes(db);
  server = createApp(db).listen(0);
  base = `http://localhost:${server.address().port}/api`;
  [student, analyst] = [await login('student'), await login('analyst')];
});
after(async () => { server.close(); await db.close(); });

test('wrong password and weak password are refused', async () => {
  assert.equal((await call('POST', '/accounts/login', { body: { email: 'student@demo.example.com', password: 'nope' } })).status, 401);
  assert.equal((await call('POST', '/accounts/signup', { body: { role: 'student', name: 'Al', email: 'a@b.co', password: 'short' } })).status, 400);
});

test('nobody can sign up as an admin', async () => {
  assert.equal((await call('POST', '/accounts/signup', { body: { role: 'admin', name: 'Eve', email: 'eve@test.co', password: 'long-enough' } })).status, 400);
});

test('each area is closed to other roles', async () => {
  assert.equal((await call('GET', '/analytics')).status, 401);
  assert.equal((await call('GET', '/analytics', { token: student })).status, 403);
  assert.equal((await call('GET', '/teach', { token: student })).status, 403);
  assert.equal((await call('GET', '/analytics', { token: analyst })).status, 200);
});

test('booking charges the server price and splits it 80/20', async () => {
  const { tutor, body } = await firstOpening(90);
  const res = await call('POST', '/bookings', { token: student, body: { ...body, price_cents: 1 } });
  assert.equal(res.status, 201);
  const { rows: [b] } = await db.query('SELECT * FROM bookings WHERE id = $1', [res.body.id]);
  assert.equal(b.price_cents, tutor.hourly_rate_cents * 1.5);
  assert.equal(b.platform_fee_cents, Math.round(b.price_cents * 0.2));
  assert.equal(b.platform_fee_cents + b.tutor_payout_cents, b.price_cents);
  assert.match(b.meeting_url, /^https:\/\//);
});

test('two students racing for one time: exactly one gets it', async () => {
  const { body, tutor } = await firstOpening(60, 1);
  const tokens = await Promise.all([1, 2, 3, 4].map((n) => signup('student', `race${n}@test.co`)));
  const codes = (await Promise.all(tokens.map((token) => call('POST', '/bookings', { token, body })))).map((r) => r.status).sort();
  assert.deepEqual(codes, [201, 409, 409, 409]);
  const after = (await call('GET', `/tutors/${tutor.id}/openings?minutes=60`)).body;
  assert.ok(!after.includes(body.startsAt));
});

test('the database itself blocks an overlap', async () => {
  await assert.rejects(db.query(
    `INSERT INTO bookings (student_id, tutor_id, course_id, starts_at, ends_at, price_cents, platform_fee_cents, tutor_payout_cents, meeting_url)
     SELECT 1001, tutor_id, course_id, starts_at + interval '15 minutes', ends_at, 100, 20, 80, 'x' FROM bookings WHERE status = 'completed' LIMIT 1`),
  { code: '23P01' });
});

test('early cancel refunds in full, late cancel pays the tutor', async () => {
  const { rows } = await db.query(
    `SELECT b.id, b.starts_at FROM bookings b JOIN users u ON u.id = b.student_id
     WHERE u.email = 'student@demo.example.com' AND b.status = 'confirmed' AND b.starts_at > now() ORDER BY b.starts_at`);
  const early = rows.at(-1), late = rows[0];
  await db.query(`UPDATE bookings SET starts_at = now() + interval '3 hours', ends_at = now() + interval '4 hours' WHERE id = $1`, [late.id]);

  assert.deepEqual((await call('POST', `/bookings/${early.id}/cancel`, { token: student })).body, { refunded: true });
  assert.deepEqual((await call('POST', `/bookings/${late.id}/cancel`, { token: student })).body, { refunded: false });
  assert.equal((await call('POST', `/bookings/${early.id}/cancel`, { token: student })).status, 409);
  const net = async (id) => (await db.query('SELECT sum(amount_cents)::int AS n FROM payments WHERE booking_id = $1', [id])).rows[0].n;
  assert.equal(await net(early.id), 0);
  assert.ok(await net(late.id) > 0);
  assert.equal((await db.query('SELECT 1 FROM payouts WHERE booking_id = $1', [late.id])).rows.length, 1);
});

test('students cannot touch each other\'s sessions', async () => {
  const other = await signup('student', 'other@test.co');
  const { rows: [b] } = await db.query(`SELECT id FROM bookings WHERE status = 'completed' LIMIT 1`);
  assert.equal((await call('POST', `/bookings/${b.id}/cancel`, { token: other })).status, 404);
  assert.equal((await call('POST', `/bookings/${b.id}/review`, { token: other, body: { rating: 1 } })).status, 409);
});

test('a new tutor can set up, open time, and be found', async () => {
  const token = await signup('tutor', 'new.tutor@test.co');
  const startsAt = new Date(Math.ceil(Date.now() / 3.6e6) * 3.6e6 + 48 * 3.6e6);
  const block = { startsAt: startsAt.toISOString(), endsAt: new Date(+startsAt + 2 * 3.6e6).toISOString() };
  const profile = { headline: 'Astronomy made plain', bio: '', hourlyRate: 25, meetingUrl: 'https://zoom.us/j/123', courseIds: [11] };
  assert.equal((await call('PUT', '/teach/profile', { token, body: { ...profile, meetingUrl: 'javascript:alert(1)' } })).status, 400);
  assert.equal((await call('PUT', '/teach/profile', { token, body: profile })).status, 200);
  assert.equal((await call('POST', '/teach/availability', { token, body: block })).status, 201);
  assert.equal((await call('POST', '/teach/availability', { token, body: block })).status, 409);
  const found = (await call('GET', '/tutors?course=11&maxRate=25')).body;
  assert.ok(found.some((t) => t.headline === 'Astronomy made plain'));
});

test('a tutor closes a finished session once, and is paid once', async () => {
  const token = await login('tutor');
  const { sessions } = (await call('GET', '/teach', { token })).body;
  const past = sessions.find((s) => new Date(s.ends_at) < new Date());
  const finish = () => call('POST', `/teach/sessions/${past.id}/finish`, { token, body: { outcome: 'completed' } });
  assert.equal((await finish()).status, 200);
  assert.equal((await finish()).status, 409);
  assert.equal((await db.query('SELECT 1 FROM payouts WHERE booking_id = $1', [past.id])).rows.length, 1);
});

test('a search that finds nobody is still recorded', async () => {
  const count = async () => (await db.query('SELECT count(*)::int AS n FROM searches')).rows[0].n;
  const n = await count();
  assert.deepEqual((await call('GET', '/tutors?subject=1&day=2031-01-01&part=evening')).body, []);
  assert.equal(await count(), n + 1);
});

async function makeAdmin(email) {
  const token = await signup('student', email);
  await db.query("UPDATE users SET role = 'admin' WHERE email = $1", [email]);
  return token;
}
const idOf = async (email) => (await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0]?.id;

test('only a real admin can manage users, not the demo analyst', async () => {
  assert.equal((await call('GET', '/admin/users', { token: analyst })).status, 403);
  assert.equal((await call('DELETE', '/admin/users/1001', { token: student })).status, 403);
});

test('an admin can edit, close, reopen and delete an account', async () => {
  const admin = await makeAdmin('admin1@test.co');
  const person = await signup('student', 'person@test.co');
  const id = await idOf('person@test.co');
  assert.equal((await call('PATCH', `/admin/users/${id}`, { token: admin, body: { name: 'New Name', email: 'student@demo.example.com' } })).status, 409);
  assert.equal((await call('PATCH', `/admin/users/${id}`, { token: admin, body: { name: 'New Name', email: 'person2@test.co' } })).status, 200);
  assert.equal((await call('GET', '/admin/users?search=person2', { token: admin })).body.users[0].name, 'New Name');

  await call('POST', `/admin/users/${id}/active`, { token: admin, body: { active: false } });
  assert.equal((await call('GET', '/bookings', { token: person })).status, 401);   // the old token stops at once
  assert.equal((await call('POST', '/accounts/login', { body: { email: 'person2@test.co', password: 'long-enough' } })).status, 403);
  await call('POST', `/admin/users/${id}/active`, { token: admin, body: { active: true } });
  assert.equal((await call('GET', '/bookings', { token: person })).status, 200);

  assert.equal((await call('DELETE', `/admin/users/${id}`, { token: admin })).status, 200);
  assert.equal(await idOf('person2@test.co'), undefined);
});

test('deleting a busy tutor refunds open sessions and keeps the reports the same', async () => {
  const admin = await makeAdmin('admin2@test.co');
  const buyer = await signup('student', 'buyer@test.co');
  const { body, tutor } = await firstOpening(30);
  const { body: booking } = await call('POST', '/bookings', { token: buyer, body });
  const kept = async () => (await runQuery(db, '01_monthly_revenue')).reduce((n, r) => n + r.platform_usd, 0).toFixed(2);
  const before = await kept();
  assert.equal((await call('DELETE', `/admin/users/${tutor.id}`, { token: admin })).status, 200);
  assert.equal(await kept(), before);
  const mine = (await call('GET', '/bookings', { token: buyer })).body.find((b) => b.id === booking.id);
  assert.deepEqual([mine.status, mine.refunded, mine.tutor], ['cancelled', true, 'Deleted user']);
  assert.equal((await call('GET', `/tutors/${tutor.id}`)).status, 404);
});

test('admins cannot delete each other or themselves', async () => {
  const admin = await makeAdmin('admin3@test.co');
  assert.equal((await call('DELETE', `/admin/users/${await idOf('admin3@test.co')}`, { token: admin })).status, 403);
});

test('every data quality check finds 0 problems, even after the tests above', async () => {
  for (const row of await runQuery(db, '00_data_quality')) assert.equal(row.problems, 0, row.check_name);
});

test('the Excel report has one sheet per question', async () => {
  const res = await fetch(`${base}/analytics/report.xlsx`, { headers: { Authorization: `Bearer ${analyst}` } });
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await res.arrayBuffer());
  assert.equal(book.worksheets.length, queryNames.length);
  assert.equal(book.getWorksheet('monthly revenue').rowCount, (await runQuery(db, '01_monthly_revenue')).length + 1);
});

test('reports agree with each other', async () => {
  const total = (rows, key) => Math.round(rows.reduce((n, r) => n + r[key], 0) * 100);
  const monthly = await runQuery(db, '01_monthly_revenue');
  const subject = await runQuery(db, '02_subject_performance');
  assert.equal(total(monthly, 'platform_usd'), total(subject, 'platform_usd'));
  assert.equal(queryNames.length, 9);
});
