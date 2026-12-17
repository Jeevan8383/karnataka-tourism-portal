// Deletes the SQLite database file so the next server start reseeds demo data.
// WARNING: this permanently deletes every registered account, booking,
// listing, review and notification stored in the database. Use only when you
// want a clean demo. Usage: npm run db:reset
import fs from 'node:fs';
import { DEFAULT_DB_PATH, openDatabase } from './db.js';

const dbPath = process.env.KARNATAKA_DB || DEFAULT_DB_PATH;
for (const suffix of ['', '-wal', '-shm']) {
  if (fs.existsSync(dbPath + suffix)) fs.rmSync(dbPath + suffix);
}
const { db } = openDatabase(dbPath);
const users = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
db.close();
console.log(`Database reset complete: ${dbPath}`);
console.log(`Fresh demo data seeded (${users} users including the 3 demo logins).`);
console.log('Start the portal with: npm start');
