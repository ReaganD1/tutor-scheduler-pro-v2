import { createApp } from './app.js';
import { DATA_DIR, PORT } from './config.js';
import { openDb } from './db.js';
import { openUpcomingTimes, seed } from './seed.js';

const db = await openDb(DATA_DIR);
const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM users');
if (n === 0) {
  console.log('Empty database: adding the demo data (about 10 seconds)...');
  await seed(db);
}
await openUpcomingTimes(db);
createApp(db).listen(PORT, () => console.log(`Tutor Scheduler Pro API on http://localhost:${PORT}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await db.close(); process.exit(0); });
