// Deletes the SQLite database file so the next server start reseeds demo data.
// WARNING: this permanently deletes every registered account, booking,
// listing, review and notification stored in the database. Use only when you
// want a clean demo. Usage: npm run db:reset
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_DB_PATH, openDatabase } from './db.js';

const dbPath = process.env.KARNATAKA_DB || DEFAULT_DB_PATH;
if (dbPath === ':memory:') {
  console.error('KARNATAKA_DB is :memory: — nothing to reset.');
  process.exit(1);
}
// Safety: only delete inside server/data unless explicitly forced.
const dataDir = path.dirname(DEFAULT_DB_PATH);
if (!path.resolve(dbPath).startsWith(dataDir + path.sep) && !process.argv.includes('--force')) {
  console.error(`Refusing to delete ${dbPath}: it is outside ${dataDir}. Re-run with --force if you really mean it.`);
  process.exit(1);
}
for (const suffix of ['', '-wal', '-shm']) {
  if (fs.existsSync(dbPath + suffix)) fs.rmSync(dbPath + suffix);
}
const { db } = openDatabase(dbPath);
const users = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
db.close();
console.log(`Database reset complete: ${dbPath}`);
console.log(`Fresh demo data seeded (${users} users including the 3 demo logins).`);
console.log('Start the portal with: npm start');
