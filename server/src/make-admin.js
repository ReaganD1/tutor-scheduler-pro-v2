// Turns an existing student account into an admin. Stop the app first, then: npm run make-admin you@example.com
import { DATA_DIR } from './config.js';
import { openDb } from './db.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Add the email you signed up with: npm run make-admin you@example.com');
  process.exit(1);
}
const db = await openDb(DATA_DIR);
const { rows } = await db.query(
  `UPDATE users SET role = 'admin', reminder_group = NULL
   WHERE email = $1 AND role = 'student' AND active AND email NOT LIKE '%@demo.example.com'
     AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.student_id = users.id) RETURNING name`, [email]);
await db.close();
if (rows[0]) console.log(`${rows[0].name} is now an admin. Start the app and sign in again.`);
else {
  console.error(`No change. ${email} must be a student account you made on the website, with no bookings yet.`);
  process.exitCode = 1;
}
