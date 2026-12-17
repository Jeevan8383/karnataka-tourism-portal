// Vercel serverless entry point: same REST API as server/index.js.
// NOTE: Vercel's filesystem is temporary, so the SQLite file lives in /tmp
// and is re-seeded on cold starts. Demo logins always work; registrations,
// bookings and KYC made on the deployed site may reset. For permanent data,
// use a hosted database (e.g. Turso) or a persistent-disk host.
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';

const { db } = openDatabase(process.env.KARNATAKA_DB || '/tmp/karnataka.db');
const server = createApp(db);
const handler = server.listeners('request')[0];

export default handler;
