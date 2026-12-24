// PostgreSQL through PGlite: the real Postgres engine running inside Node, so there is nothing to install.
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { ROOT } from './config.js';

export async function openDb(dir) {
  if (dir) fs.mkdirSync(path.dirname(dir), { recursive: true });
  const db = await PGlite.create({ dataDir: dir, extensions: { btree_gist } });
  const { rows } = await db.query("SELECT to_regclass('public.bookings') IS NOT NULL AS ready");
  const file = rows[0].ready ? 'db/upgrade.sql' : 'db/schema.sql';
  await db.exec(fs.readFileSync(path.join(ROOT, file), 'utf8'));
  return db;
}
