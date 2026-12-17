// Backend entry point: REST API + SQLite database + built frontend.
// Usage: npm start   (or: npm run server)
// Port: 4000 by default, override with the PORT environment variable.
import { openDatabase } from './db.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 4000;
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Invalid PORT "${process.env.PORT}". Use a number between 1 and 65535.`);
  process.exit(1);
}
const host = process.env.HOST || '127.0.0.1';
const { db, seeded, dbPath } = openDatabase();
const server = createApp(db);

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. Close the other portal window, or start with a different PORT.`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
server.listen(port, host, () => {
  console.log('================================================');
  console.log(' Smart Local Tourism Business Portal – Karnataka');
  console.log(' Think Smart and Trip Smart');
  console.log('================================================');
  console.log(` Backend + database ready: http://127.0.0.1:${port}`);
  console.log(` API health check:         http://127.0.0.1:${port}/api/health`);
  console.log(` Database file:            ${dbPath}${seeded ? ' (created and seeded)' : ''}`);
  console.log(' Keep this window open while you use the portal.');
  console.log(' Press Ctrl+C in this window to stop it.');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => { db.close(); process.exit(0); }));
}
