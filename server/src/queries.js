// The SQL files in analytics/queries are the single source for every reported number:
// the dashboard, the CSV export and the notebook all use these results.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

const DIR = path.join(ROOT, 'analytics/queries');
export const queryNames = fs.readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => f.slice(0, -4));
const sql = Object.fromEntries(queryNames.map((n) => [n, fs.readFileSync(path.join(DIR, `${n}.sql`), 'utf8')]));

export const runQuery = async (db, name) => (await db.query(sql[name])).rows;
