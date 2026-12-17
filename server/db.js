// SQLite database layer for the Karnataka Tourism Portal backend.
// Node.js built-in modules only (node:sqlite) — zero npm dependencies,
// same pattern as the MealMate project. Requires Node >= 22.5.
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEMO_CREDENTIALS, SEED_BOOKINGS, SEED_DISTRICTS, SEED_KYC,
  SEED_LISTINGS, SEED_REVIEWS, SEED_TRIPS,
} from '../src/data.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DB_PATH = path.join(here, 'data', 'karnataka.db');

// ---- Password hashing (scrypt, per-user random salt) ----
export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return { salt, hash };
}
export function verifyPassword(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(String(expectedHash), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
export const randomToken = () => crypto.randomBytes(32).toString('hex');
export const newId = (prefix) => `${prefix}-${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('tourist','business','admin')),
  business_name TEXT,
  business_type TEXT,
  district TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  remember INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS login_attempts (
  email TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);
CREATE TABLE IF NOT EXISTS districts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  region TEXT NOT NULL,
  themes TEXT NOT NULL DEFAULT '[]',
  places TEXT NOT NULL DEFAULT '[]',
  best_season TEXT NOT NULL DEFAULT 'Oct–Feb',
  description TEXT NOT NULL DEFAULT '',
  safety TEXT NOT NULL DEFAULT '',
  lat REAL,
  lng REAL
);
CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  owner_email TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('homestay','guide','cultural')),
  district TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0),
  unit TEXT NOT NULL,
  rating REAL NOT NULL DEFAULT 4.5,
  reviews_count INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  capacity INTEGER NOT NULL DEFAULT 10,
  phone TEXT NOT NULL DEFAULT '',
  emoji TEXT NOT NULL DEFAULT '📍',
  features TEXT NOT NULL DEFAULT '[]',
  lat REAL,
  lng REAL,
  verified INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('approved','pending','rejected')),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  days INTEGER NOT NULL CHECK (days >= 1),
  price INTEGER NOT NULL CHECK (price > 0),
  districts TEXT NOT NULL DEFAULT '[]',
  description TEXT NOT NULL DEFAULT '',
  emoji TEXT NOT NULL DEFAULT '🧳',
  published INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id TEXT REFERENCES listings(id) ON DELETE SET NULL,
  trip_id TEXT REFERENCES trips(id) ON DELETE SET NULL,
  listing_name TEXT NOT NULL,
  type TEXT NOT NULL,
  district TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  owner_email TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}',
  subtotal INTEGER NOT NULL,
  tax INTEGER NOT NULL,
  total INTEGER NOT NULL,
  payment TEXT NOT NULL DEFAULT 'Demo UPI (simulated)',
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending','confirmed','completed','cancelled')),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS favourites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('districts','listings')),
  item_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, kind, item_id)
);
CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  author TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS planner_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'My Trip Plan',
  districts TEXT NOT NULL DEFAULT '[]',
  days INTEGER NOT NULL DEFAULT 3,
  travellers INTEGER NOT NULL DEFAULT 2,
  style TEXT NOT NULL DEFAULT 'comfort',
  budget INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kyc (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  business_name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  business_type TEXT NOT NULL,
  district TEXT NOT NULL,
  pan_masked TEXT NOT NULL,
  aadhaar_masked TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  submitted_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info',
  link TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_owner ON bookings(owner_email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status, type, district);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
`;

const nowISO = () => new Date().toISOString();
const roleToDb = (role) => (role === 'user' ? 'tourist' : role);

function insertUser(db, { id, name, email, password, role, businessName = null, businessType = null, district = null, isDemo = 0 }) {
  const { salt, hash } = hashPassword(password);
  db.prepare(`INSERT INTO users (id,name,email,password_hash,salt,role,business_name,business_type,district,is_demo,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(id, name, email.toLowerCase(), hash, salt, roleToDb(role), businessName, businessType, district, isDemo, nowISO());
}

export function notifyUser(db, userId, title, message, type = 'info', link = null) {
  if (!userId) return;
  db.prepare('INSERT INTO notifications (id,user_id,title,message,type,link,is_read,created_at) VALUES (?,?,?,?,?,?,0,?)')
    .run(newId('n'), userId, title, message, type, link, nowISO());
}
export function notifyEmail(db, email, title, message, type = 'info', link = null) {
  const row = db.prepare('SELECT id FROM users WHERE email = ?').get(String(email || '').toLowerCase());
  if (row) notifyUser(db, row.id, title, message, type, link);
}
export function notifyRole(db, role, title, message, type = 'info', link = null) {
  const rows = db.prepare('SELECT id FROM users WHERE role = ?').all(roleToDb(role));
  for (const row of rows) notifyUser(db, row.id, title, message, type, link);
}

function seed(db) {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count > 0) return false;

  db.exec('BEGIN IMMEDIATE');
  try {
    // Demo users (passwords hashed with scrypt; logins unchanged).
    for (const demo of DEMO_CREDENTIALS) {
      insertUser(db, { ...demo, isDemo: 1, businessType: demo.businessName ? 'Homestay & Experiences' : null });
    }
    // Placeholder seed accounts that own demo data but cannot be logged into
    // (random unknown passwords) so foreign keys stay valid.
    insertUser(db, { id: 'u-newhost', name: 'New Host', email: 'newhost@example.demo', password: randomToken(), role: 'business', businessName: 'New Malnad Farm Stay', businessType: 'Homestay', district: 'Shivamogga' });
    insertUser(db, { id: 'u-guest', name: 'Demo Guest', email: 'guest@example.demo', password: randomToken(), role: 'tourist' });

    const userIdByEmail = (email) => db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase())?.id || null;

    const insDistrict = db.prepare(`INSERT INTO districts (id,name,region,themes,places,best_season,description,safety,lat,lng)
      VALUES (?,?,?,?,?,?,?,?,?,?)`);
    for (const d of SEED_DISTRICTS) {
      insDistrict.run(d.id, d.name, d.region, JSON.stringify(d.themes), JSON.stringify(d.places),
        d.bestSeason, d.description, d.safetyTip, d.lat ?? null, d.lng ?? null);
    }

    const insListing = db.prepare(`INSERT INTO listings
      (id,owner_id,owner_email,name,type,district,price,unit,rating,reviews_count,description,capacity,phone,emoji,features,lat,lng,verified,status,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const l of SEED_LISTINGS) {
      insListing.run(l.id, userIdByEmail(l.owner), l.owner, l.name, l.type, l.district, l.price, l.unit,
        l.rating, l.reviewsCount, l.description, l.capacity, l.phone, l.emoji,
        JSON.stringify(l.features || []), l.lat ?? null, l.lng ?? null,
        l.verified ? 1 : 0, l.status, nowISO());
    }

    const insTrip = db.prepare('INSERT INTO trips (id,title,days,price,districts,description,emoji,published) VALUES (?,?,?,?,?,?,?,?)');
    for (const t of SEED_TRIPS) {
      insTrip.run(t.id, t.title, t.days, t.price, JSON.stringify(t.districts), t.description, t.emoji, t.published ? 1 : 0);
    }

    const insBooking = db.prepare(`INSERT INTO bookings
      (id,user_id,listing_id,trip_id,listing_name,type,district,customer_email,customer_name,owner_id,owner_email,details,subtotal,tax,total,payment,status,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const b of SEED_BOOKINGS) {
      insBooking.run(b.id, userIdByEmail(b.customer), b.listingId, null, b.listingName, b.type, b.district,
        b.customer, b.customerName, userIdByEmail(b.owner), b.owner, JSON.stringify(b.details), b.subtotal, b.tax, b.total,
        b.payment, b.status, b.createdAt);
    }

    const insReview = db.prepare('INSERT INTO reviews (id,user_id,listing_id,author,rating,text,created_at) VALUES (?,?,?,?,?,?,?)');
    for (const r of SEED_REVIEWS) {
      const authorEmail = r.author === 'Demo Guest' ? 'guest@example.demo' : 'tourist@karnataka.demo';
      insReview.run(r.id, userIdByEmail(authorEmail), r.listingId, r.author, r.rating, r.text, r.createdAt);
    }

    const insKyc = db.prepare(`INSERT INTO kyc (id,user_id,email,business_name,owner_name,business_type,district,pan_masked,aadhaar_masked,status,submitted_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    for (const k of SEED_KYC) {
      insKyc.run(k.id, userIdByEmail(k.email), k.email, k.businessName, k.ownerName, k.businessType,
        k.district, k.panMasked, k.aadhaarMasked, k.status, k.submittedAt);
    }

    // Default trip planner for the demo tourist + welcome notifications.
    db.prepare(`INSERT INTO planner_items (id,user_id,title,districts,days,travellers,style,budget,notes,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run('plan-demo-tourist', userIdByEmail('tourist@karnataka.demo'), 'My Trip Plan',
        JSON.stringify(['Kodagu', 'Mysuru']), 3, 2, 'comfort', null, '', nowISO());

    for (const demo of DEMO_CREDENTIALS) {
      notifyEmail(db, demo.email, 'Welcome to Karnataka Tourism Portal',
        `Namaste ${demo.name}! Explore Districts, book homestays, guides and cultural businesses, and watch this bell for booking updates. (Demo email/SMS notifications are simulated in-app.)`,
        'welcome', demo.role === 'user' ? '/home' : demo.role === 'business' ? '/business' : '/admin');
    }
    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** Open (creating + seeding on first run) the SQLite database. */
function migrate(db) {
  // bookings.owner_id (added after first release): authorize business
  // bookings by user ID, not by email string, so email reuse inherits nothing.
  const cols = db.prepare('PRAGMA table_info(bookings)').all().map((c) => c.name);
  if (!cols.includes('owner_id')) {
    db.exec('ALTER TABLE bookings ADD COLUMN owner_id TEXT REFERENCES users(id) ON DELETE SET NULL');
  }
  db.exec(`UPDATE bookings SET owner_id = (
      SELECT id FROM users WHERE users.email = bookings.owner_email)
    WHERE owner_id IS NULL AND owner_email != ''`);
  // Repair a partial/old DB: seed catalogue rows that are missing entirely.
  if (db.prepare('SELECT COUNT(*) AS c FROM districts').get().c === 0) {
    const ins = db.prepare(`INSERT OR IGNORE INTO districts (id,name,region,themes,places,best_season,description,safety,lat,lng)
      VALUES (?,?,?,?,?,?,?,?,?,?)`);
    for (const d of SEED_DISTRICTS) {
      ins.run(d.id, d.name, d.region, JSON.stringify(d.themes), JSON.stringify(d.places),
        d.bestSeason, d.description, d.safetyTip, d.lat ?? null, d.lng ?? null);
    }
  }
  if (db.prepare('SELECT COUNT(*) AS c FROM trips').get().c === 0) {
    const ins = db.prepare('INSERT OR IGNORE INTO trips (id,title,days,price,districts,description,emoji,published) VALUES (?,?,?,?,?,?,?,?)');
    for (const tr of SEED_TRIPS) {
      ins.run(tr.id, tr.title, tr.days, tr.price, JSON.stringify(tr.districts), tr.description, tr.emoji, tr.published ? 1 : 0);
    }
  }
}

export function openDatabase(dbPath = process.env.KARNATAKA_DB || DEFAULT_DB_PATH) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(SCHEMA);
  const seeded = seed(db);
  migrate(db);
  return { db, seeded, dbPath };
}
