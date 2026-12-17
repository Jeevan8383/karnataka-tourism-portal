// REST API for the Smart Local Tourism Business Portal – Karnataka.
// Node.js built-in modules only (node:http + node:sqlite via ./db.js).
// Auth: scrypt password hashes, random session tokens stored hashed in the
// DB, HttpOnly cookie, expiry, 5-attempt lockout, server-side role guards.
// Payments and email/SMS remain clearly simulated (demo project).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hashPassword, verifyPassword, sha256, randomToken, newId,
  notifyUser, notifyEmail, notifyRole,
} from './db.js';
import { calcBookingPrice, validateBooking, canTransition, slugify } from '../src/logic.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(here, '..', 'dist');
const COOKIE = 'karnataka_session';
const GENERIC_LOGIN_ERROR = 'Invalid email or password. Please check your details and try again.';
const ADMIN_EMAIL = 'admin@karnataka.demo';
const MAX_BODY = 256 * 1024;

const roleToDb = (r) => (r === 'user' ? 'tourist' : r);
const roleToUi = (r) => (r === 'tourist' ? 'user' : r);
const normalizeEmail = (e) => String(e || '').trim().toLowerCase();
const isValidEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(e));
const parseJson = (v, fallback) => { try { return JSON.parse(v); } catch { return fallback; } };
const nowISO = () => new Date().toISOString();
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isStringArray = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim().length > 0);
const safeDecode = (v) => { try { return decodeURIComponent(v); } catch { return null; } };
// Dummy hash so unknown-email logins take the same time as wrong-password ones.
const DUMMY_HASH = hashPassword('dummy-password-for-timing');

function passwordErrors(password) {
  const pw = String(password || '');
  const errors = [];
  if (pw.length < 8) errors.push('Password must be at least 8 characters.');
  if (!/[A-Za-z]/.test(pw)) errors.push('Password must include at least one letter.');
  if (!/[0-9]/.test(pw)) errors.push('Password must include at least one number.');
  return errors;
}

// ---- Row -> API shape (matches what the React UI already expects) ----
export const publicUser = (u, session = null) => (u ? {
  id: u.id, name: u.name, email: u.email, role: roleToUi(u.role),
  ...(u.business_name ? { businessName: u.business_name } : {}),
  ...(u.business_type ? { businessType: u.business_type } : {}),
  ...(u.district ? { district: u.district } : {}),
  isDemo: !!u.is_demo,
  ...(session ? { expiresAt: session.expires_at, remember: !!session.remember } : {}),
} : null);
const districtOut = (d) => ({
  id: d.id, name: d.name, region: d.region, themes: parseJson(d.themes, []),
  places: parseJson(d.places, []), bestSeason: d.best_season,
  description: d.description, safetyTip: d.safety, lat: d.lat, lng: d.lng,
});
const listingOut = (l, includeOwner = true) => ({
  id: l.id, name: l.name, type: l.type, district: l.district, price: l.price,
  unit: l.unit, rating: l.rating, reviewsCount: l.reviews_count,
  description: l.description, capacity: l.capacity, phone: l.phone,
  emoji: l.emoji, features: parseJson(l.features, []), lat: l.lat, lng: l.lng,
  owner: includeOwner ? l.owner_email : '', verified: !!l.verified, status: l.status,
});
const tripOut = (t) => ({
  id: t.id, title: t.title, days: t.days, price: t.price,
  districts: parseJson(t.districts, []), description: t.description,
  emoji: t.emoji, published: !!t.published,
});
const bookingOut = (b) => ({
  id: b.id, listingId: b.listing_id, tripId: b.trip_id, listingName: b.listing_name,
  type: b.type, district: b.district, customer: b.customer_email,
  customerName: b.customer_name, owner: b.owner_email,
  details: parseJson(b.details, {}), subtotal: b.subtotal, tax: b.tax,
  total: b.total, payment: b.payment, status: b.status, createdAt: b.created_at,
});
const reviewOut = (r) => ({
  id: r.id, listingId: r.listing_id, author: r.author, rating: r.rating,
  text: r.text, createdAt: r.created_at,
});
const kycOut = (k) => ({
  id: k.id, businessName: k.business_name, ownerName: k.owner_name, email: k.email,
  businessType: k.business_type, district: k.district, panMasked: k.pan_masked,
  aadhaarMasked: k.aadhaar_masked, status: k.status, submittedAt: k.submitted_at,
});
const notificationOut = (n, email) => ({
  id: n.id, title: n.title, message: n.message, type: n.type, link: n.link,
  read: !!n.is_read, createdAt: n.created_at,
  demoChannel: `Demo email/SMS sent to ${email} (simulated)`,
});
const plannerOut = (p) => ({
  id: p.id, title: p.title, districts: parseJson(p.districts, []), days: p.days,
  travellers: p.travellers, style: p.style, budget: p.budget, notes: p.notes,
});

export function createApp(db) {
  const getUserByEmail = (email) => db.prepare('SELECT * FROM users WHERE email = ?').get(normalizeEmail(email));
  const getUserById = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);

  function createSession(user, remember) {
    const token = randomToken();
    const ms = remember ? 7 * 24 * 3600 * 1000 : 24 * 3600 * 1000;
    const expiresAt = new Date(Date.now() + ms).toISOString();
    db.prepare('INSERT INTO sessions (token_hash,user_id,remember,expires_at,created_at) VALUES (?,?,?,?,?)')
      .run(sha256(token), user.id, remember ? 1 : 0, expiresAt, nowISO());
    return { token, expiresAt, remember: !!remember, maxAge: Math.floor(ms / 1000) };
  }
  function sessionFromRequest(req) {
    const cookie = String(req.headers.cookie || '');
    const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
    const bearer = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
    const token = match ? safeDecode(match[1]) : bearer?.[1];
    if (!token) return null;
    const row = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(sha256(token));
    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(row.token_hash);
      return null;
    }
    const user = getUserById(row.user_id);
    if (!user) return null;
    return { user, session: row, token };
  }
  const secureFlag = (req) => (req?.headers?.['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production' ? '; Secure' : '');
  const sessionCookie = (s, req) => `${COOKIE}=${encodeURIComponent(s.token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${s.maxAge}${secureFlag(req)}`;
  const clearCookieFor = (req) => `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag(req)}`;

  function send(res, status, body, headers = {}) {
    const payload = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
    res.end(payload);
  }
  const fail = (res, status, error, extra = {}) => send(res, status, { error, ...extra });

  async function readBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) { const e = new Error('Request body too large.'); e.status = 413; throw e; }
      chunks.push(chunk);
    }
    if (!chunks.length) return {};
    let parsed;
    try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw new Error('Invalid JSON body.'); }
    if (!isPlainObject(parsed)) throw new Error('Request body must be a JSON object.');
    return parsed;
  }

  // Returns auth context or sends 401/403 and returns null.
  function requireAuth(req, res, roles = null) {
    const auth = sessionFromRequest(req);
    if (!auth) { fail(res, 401, 'Please sign in to continue.'); return null; }
    if (roles && !roles.map(roleToDb).includes(auth.user.role)) {
      fail(res, 403, 'You do not have permission to do this.');
      return null;
    }
    return auth;
  }

  function bookingId() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const base = `KT-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
    const row = db.prepare('SELECT MAX(CAST(substr(id, 13) AS INTEGER)) AS m FROM bookings WHERE id LIKE ?').get(`${base}-%`);
    return `${base}-${Math.max(1001, (row?.m || 1000) + 1)}`;
  }

  // Run fn in a transaction so multi-write flows never commit half-finished.
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(); db.exec('COMMIT'); return out; }
    catch (e) { try { db.exec('ROLLBACK'); } catch { /* already rolled back */ } throw e; }
  }
  const districtExists = (name) => !!db.prepare('SELECT id FROM districts WHERE name = ?').get(String(name || '').trim());

  function validateListingInput(body, partial = false) {
    const errors = [];
    const has = (k) => body[k] !== undefined;
    if ((!partial || has('name')) && String(body.name || '').trim().length < 3) errors.push('Listing name must be at least 3 characters.');
    if ((!partial || has('type')) && !['homestay', 'guide', 'cultural'].includes(body.type)) errors.push('Listing type must be homestay, guide or cultural.');
    if ((!partial || has('district')) && !String(body.district || '').trim()) errors.push('District is required.');
    else if ((!partial || has('district')) && !districtExists(body.district)) errors.push('Please choose a valid Karnataka district.');
    if ((!partial || has('price')) && !(Number.isFinite(Number(body.price)) && Math.round(Number(body.price)) >= 1)) errors.push('Price must be more than ₹0.');
    if (has('capacity') && !(Number.isInteger(Number(body.capacity)) && Number(body.capacity) >= 1 && Number(body.capacity) <= 1000)) errors.push('Capacity must be a whole number between 1 and 1000.');
    if (has('features') && body.features != null && !isStringArray(body.features)) errors.push('Features must be a list of text items.');
    if (has('emoji') && body.emoji != null && typeof body.emoji !== 'string') errors.push('Emoji must be text.');
    if (has('phone') && body.phone && !/^[6-9][0-9]{9}$/.test(String(body.phone).trim())) errors.push('Enter a valid 10-digit Indian mobile number.');
    if ((!partial || has('description')) && String(body.description || '').trim().length < 20) errors.push('Description should be at least 20 characters.');
    if (has('lat') && body.lat != null && !(Number.isFinite(Number(body.lat)) && Number(body.lat) >= -90 && Number(body.lat) <= 90)) errors.push('Latitude must be between -90 and 90.');
    if (has('lng') && body.lng != null && !(Number.isFinite(Number(body.lng)) && Number(body.lng) >= -180 && Number(body.lng) <= 180)) errors.push('Longitude must be between -180 and 180.');
    return errors;
  }
  const unitFor = { homestay: 'per night', guide: 'per day', cultural: 'per person' };

  async function handleApi(req, res, url) {
    const rawParts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
    const parts = rawParts.map(safeDecode);
    if (parts.some((x) => x === null)) return fail(res, 400, 'Invalid URL encoding.');
    const method = req.method;
    const route = parts.join('/');
    let body = {};
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      try { body = await readBody(req); }
      catch (e) { return fail(res, e.status || 400, e.message); }
    }

    // ---------- Health ----------
    if (route === 'health' && method === 'GET') {
      const districts = db.prepare('SELECT COUNT(*) AS c FROM districts').get().c;
      return send(res, 200, { ok: true, service: 'karnataka-tourism-portal-backend', database: 'sqlite', districts, time: nowISO() });
    }

    // ---------- Auth ----------
    if (route === 'auth/register' && method === 'POST') {
      const role = roleToDb(body.role || 'user');
      const errors = [];
      if (!['tourist', 'business'].includes(role)) errors.push('Only tourist and business accounts can register here.');
      if (String(body.name || '').trim().length < 3) errors.push('Please enter your full name.');
      if (!isValidEmail(body.email)) errors.push('Please enter a valid email address.');
      if (isValidEmail(body.email) && getUserByEmail(body.email)) errors.push('An account with this email already exists. Please sign in instead.');
      errors.push(...passwordErrors(body.password));
      if (body.password !== body.confirmPassword) errors.push('Passwords do not match.');
      if (role === 'business') {
        if (typeof body.businessName !== 'string' || body.businessName.trim().length < 3) errors.push('Please enter your business name.');
        if (typeof body.businessType !== 'string' || !body.businessType.trim()) errors.push('Please choose a business type.');
        if (typeof body.district !== 'string' || !body.district.trim()) errors.push('Please choose your district.');
        else if (!districtExists(body.district)) errors.push('Please choose a valid Karnataka district.');
      }
      if (errors.length) return fail(res, 400, errors.join(' '), { errors });
      const { salt, hash } = hashPassword(body.password);
      const id = newId('u');
      db.prepare(`INSERT INTO users (id,name,email,password_hash,salt,role,business_name,business_type,district,is_demo,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,0,?)`)
        .run(id, String(body.name).trim(), normalizeEmail(body.email), hash, salt, role,
          role === 'business' ? String(body.businessName).trim() : null,
          role === 'business' ? body.businessType.trim() : null,
          role === 'business' ? body.district.trim() : null, nowISO());
      const user = getUserById(id);
      notifyUser(db, id, 'Welcome to Karnataka Tourism Portal',
        `Your ${role === 'business' ? 'business' : 'tourist'} account is ready. Think Smart and Trip Smart!`,
        'welcome', role === 'business' ? '/business' : '/home');
      if (role === 'business') {
        notifyEmail(db, ADMIN_EMAIL, 'New business registered',
          `${user.business_name} (${user.email}) created a business account.`, 'account', '/admin/approvals');
      }
      const session = createSession(user, false);
      return send(res, 201, { user: publicUser(user, { expires_at: session.expiresAt, remember: 0 }) },
        { 'Set-Cookie': sessionCookie(session, req) });
    }

    if (route === 'auth/login' && method === 'POST') {
      const email = normalizeEmail(body.email);
      const role = body.role ? roleToDb(body.role) : null;
      const attemptKey = `${email}|${req.socket?.remoteAddress || 'unknown'}`;
      let attempt = db.prepare('SELECT * FROM login_attempts WHERE email = ?').get(attemptKey);
      if (attempt?.locked_until && new Date(attempt.locked_until).getTime() > Date.now()) {
        const lockedSeconds = Math.ceil((new Date(attempt.locked_until).getTime() - Date.now()) / 1000);
        return fail(res, 429, `Too many failed attempts. Please wait ${lockedSeconds} seconds and try again.`, { lockedSeconds });
      }
      if (attempt?.locked_until) { // lock expired: start fresh instead of re-locking on one mistake
        db.prepare('DELETE FROM login_attempts WHERE email = ?').run(attemptKey);
        attempt = null;
      }
      const user = getUserByEmail(email);
      // Always run scrypt (dummy hash for unknown/wrong-role) to avoid timing enumeration.
      const passwordOk = verifyPassword(body.password || '', user?.salt || DUMMY_HASH.salt, user?.password_hash || DUMMY_HASH.hash);
      const ok = user && (!role || user.role === role) && passwordOk;
      if (!ok) {
        const attempts = (attempt?.attempts || 0) + 1;
        const lockedUntil = attempts >= 5 ? new Date(Date.now() + 60 * 1000).toISOString() : null;
        db.prepare(`INSERT INTO login_attempts (email,attempts,locked_until) VALUES (?,?,?)
          ON CONFLICT(email) DO UPDATE SET attempts = excluded.attempts, locked_until = excluded.locked_until`)
          .run(attemptKey, attempts, lockedUntil);
        if (lockedUntil) {
          return fail(res, 429, 'Too many failed attempts. Please wait 60 seconds and try again.', { lockedSeconds: 60 });
        }
        return fail(res, 401, GENERIC_LOGIN_ERROR);
      }
      db.prepare('DELETE FROM login_attempts WHERE email = ?').run(attemptKey);
      const session = createSession(user, !!body.remember);
      return send(res, 200, { user: publicUser(user, { expires_at: session.expiresAt, remember: body.remember ? 1 : 0 }) },
        { 'Set-Cookie': sessionCookie(session, req) });
    }

    if (route === 'auth/logout' && method === 'POST') {
      const auth = sessionFromRequest(req);
      if (auth) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(auth.session.token_hash);
      return send(res, 200, { ok: true }, { 'Set-Cookie': clearCookieFor(req) });
    }

    if (route === 'auth/me' && method === 'GET') {
      const auth = sessionFromRequest(req);
      if (!auth) return fail(res, 401, 'Not signed in.');
      return send(res, 200, { user: publicUser(auth.user, auth.session) });
    }

    if (route === 'auth/change-password' && method === 'POST') {
      const auth = requireAuth(req, res); if (!auth) return;
      if (auth.user.is_demo) return fail(res, 400, 'Demo account passwords cannot be changed. Register your own account to set a personal password; demo logins always reset to the published demo password.');
      if (!verifyPassword(body.currentPassword || '', auth.user.salt, auth.user.password_hash)) {
        return fail(res, 400, 'Current password is incorrect.');
      }
      const errors = passwordErrors(body.newPassword);
      if (errors.length) return fail(res, 400, errors.join(' '), { errors });
      if (body.newPassword !== body.confirmPassword) return fail(res, 400, 'New passwords do not match.');
      const { salt, hash } = hashPassword(body.newPassword);
      db.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').run(hash, salt, auth.user.id);
      // Invalidate other sessions, keep the current one.
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(auth.user.id, auth.session.token_hash);
      notifyUser(db, auth.user.id, 'Password changed', 'Your portal password was changed successfully.', 'account', '/account');
      return send(res, 200, { ok: true });
    }

    if (route === 'auth/account' && method === 'DELETE') {
      const auth = requireAuth(req, res); if (!auth) return;
      if (auth.user.is_demo) return fail(res, 400, 'Demo accounts cannot be deleted.');
      if (!verifyPassword(body.password || '', auth.user.salt, auth.user.password_hash)) {
        return fail(res, 400, 'Password is incorrect. Account was not deleted.');
      }
      tx(() => {
        // Remove/anonymize everything this account owned so a future account
        // reusing the same email inherits no listings, KYC or bookings.
        db.prepare('DELETE FROM listings WHERE owner_id = ?').run(auth.user.id);
        db.prepare('DELETE FROM kyc WHERE user_id = ?').run(auth.user.id);
        db.prepare("UPDATE bookings SET owner_email = '' WHERE owner_id = ?").run(auth.user.id);
        db.prepare('DELETE FROM users WHERE id = ?').run(auth.user.id);
      });
      return send(res, 200, { ok: true }, { 'Set-Cookie': clearCookieFor(req) });
    }

    // ---------- Public catalogue ----------
    if (route === 'districts' && method === 'GET') {
      const rows = db.prepare('SELECT * FROM districts ORDER BY name').all();
      return send(res, 200, { districts: rows.map(districtOut) });
    }
    if (parts[0] === 'districts' && parts.length === 2 && method === 'GET') {
      const row = db.prepare('SELECT * FROM districts WHERE id = ? OR lower(name) = lower(?)').get(parts[1], parts[1]);
      if (!row) return fail(res, 404, 'District not found.');
      return send(res, 200, { district: districtOut(row) });
    }
    if (route === 'listings' && method === 'GET') {
      const auth = sessionFromRequest(req);
      let rows;
      if (auth?.user.role === 'admin') {
        rows = db.prepare('SELECT * FROM listings ORDER BY created_at DESC').all();
      } else if (auth?.user.role === 'business') {
        rows = db.prepare("SELECT * FROM listings WHERE status = 'approved' OR owner_id = ? ORDER BY created_at DESC").all(auth.user.id);
      } else {
        rows = db.prepare("SELECT * FROM listings WHERE status = 'approved' ORDER BY rating DESC").all();
      }
      const q = (url.searchParams.get('search') || '').toLowerCase();
      const type = url.searchParams.get('type');
      const district = url.searchParams.get('district');
      rows = rows.filter((l) => (!type || type === 'All' || l.type === type)
        && (!district || district === 'All' || l.district === district)
        && (!q || `${l.name} ${l.district} ${l.type} ${l.description}`.toLowerCase().includes(q)));
      return send(res, 200, { listings: rows.map((l) => listingOut(l, auth?.user.role === 'admin' || l.owner_id === auth?.user.id)) });
    }
    if (route === 'trips' && method === 'GET') {
      const auth = sessionFromRequest(req);
      const rows = auth?.user.role === 'admin'
        ? db.prepare('SELECT * FROM trips ORDER BY title').all()
        : db.prepare('SELECT * FROM trips WHERE published = 1 ORDER BY title').all();
      return send(res, 200, { trips: rows.map(tripOut) });
    }
    if (route === 'reviews' && method === 'GET') {
      const listingId = url.searchParams.get('listingId');
      const rows = listingId
        ? db.prepare('SELECT * FROM reviews WHERE listing_id = ? ORDER BY created_at DESC').all(listingId)
        : db.prepare('SELECT * FROM reviews ORDER BY created_at DESC').all();
      return send(res, 200, { reviews: rows.map(reviewOut) });
    }

    // ---------- Bookings ----------
    if (route === 'bookings' && method === 'GET') {
      const auth = requireAuth(req, res); if (!auth) return;
      let rows;
      if (auth.user.role === 'admin') rows = db.prepare('SELECT * FROM bookings ORDER BY created_at DESC').all();
      else if (auth.user.role === 'business') rows = db.prepare('SELECT * FROM bookings WHERE owner_id = ? ORDER BY created_at DESC').all(auth.user.id);
      else rows = db.prepare('SELECT * FROM bookings WHERE user_id = ? ORDER BY created_at DESC').all(auth.user.id);
      return send(res, 200, { bookings: rows.map(bookingOut) });
    }
    if (route === 'bookings' && method === 'POST') {
      const auth = requireAuth(req, res, ['user']); if (!auth) return;
      if (body.details != null && !isPlainObject(body.details)) return fail(res, 400, 'Booking details must be an object.');
      const details = body.details || {};
      let item = null; let listingId = null; let tripId = null; let ownerEmail = ADMIN_EMAIL; let ownerId = getUserByEmail(ADMIN_EMAIL)?.id || null; let district = '';
      if (body.tripId) {
        const trip = db.prepare('SELECT * FROM trips WHERE id = ? AND published = 1').get(body.tripId);
        if (!trip) return fail(res, 404, 'Trip not found or not published.');
        tripId = trip.id;
        item = { name: trip.title, type: 'trip', price: trip.price, capacity: 30 };
        district = parseJson(trip.districts, []).join(', ');
      } else {
        const listing = db.prepare("SELECT * FROM listings WHERE id = ? AND status = 'approved'").get(body.listingId || '');
        if (!listing) return fail(res, 404, 'Listing not found or not approved.');
        listingId = listing.id;
        item = listingOut(listing);
        ownerEmail = listing.owner_email;
        ownerId = listing.owner_id;
        district = listing.district;
      }
      const errors = validateBooking(item, details);
      if (errors.length) return fail(res, 400, errors.join(' '), { errors });
      // Availability: overlapping confirmed/completed bookings must not exceed capacity.
      {
        const capacity = Number(item.capacity) || 20;
        const overlap = listingId
          ? db.prepare("SELECT details FROM bookings WHERE listing_id = ? AND status IN ('confirmed','completed')").all(listingId)
          : db.prepare("SELECT details FROM bookings WHERE trip_id = ? AND status IN ('confirmed','completed')").all(tripId);
        let booked = 0;
        for (const row of overlap) {
          const d = parseJson(row.details, {});
          if (item.type === 'homestay') {
            if (d.checkIn < details.checkOut && details.checkIn < d.checkOut) booked += Number(d.guests) || 0;
          } else if (d.date === details.date) {
            booked += Number(d.groupSize || d.persons) || 0;
          }
        }
        const wanted = item.type === 'homestay' ? Number(details.guests) : Number(details.groupSize || details.persons);
        if (booked + wanted > capacity) {
          return fail(res, 409, `Sorry, this is fully booked for the selected date(s). Only ${Math.max(0, capacity - booked)} place(s) remain.`);
        }
      }
      const price = calcBookingPrice(item, details);
      const payment = ['Demo UPI (simulated)', 'Pay at property'].includes(body.payment) ? body.payment : 'Demo UPI (simulated)';
      let id = null;
      const booking = tx(() => {
        for (let attempt = 0; attempt < 5 && !id; attempt += 1) {
          const candidate = bookingId();
          try {
            db.prepare(`INSERT INTO bookings (id,user_id,listing_id,trip_id,listing_name,type,district,customer_email,customer_name,owner_id,owner_email,details,subtotal,tax,total,payment,status,created_at)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'confirmed',?)`)
              .run(candidate, auth.user.id, listingId, tripId, item.name, item.type, district,
                auth.user.email, auth.user.name, ownerId, ownerEmail, JSON.stringify(details),
                price.subtotal, price.tax, price.total, payment, nowISO().slice(0, 10));
            id = candidate;
          } catch (e) {
            if (!/UNIQUE|PRIMARY KEY/i.test(String(e.message)) || attempt === 4) throw e;
          }
        }
        return bookingOut(db.prepare('SELECT * FROM bookings WHERE id = ?').get(id));
      });
      notifyUser(db, auth.user.id, 'Booking confirmed',
        `${booking.listingName} (${booking.district}) is confirmed. Booking ID ${id}, total ₹${booking.total.toLocaleString('en-IN')}.`, 'booking', '/bookings');
      notifyEmail(db, ownerEmail, 'New booking received',
        `${auth.user.name} booked ${booking.listingName}. Booking ID ${id}, total ₹${booking.total.toLocaleString('en-IN')}.`,
        'booking', ownerEmail === ADMIN_EMAIL ? '/admin/bookings' : '/business/bookings');
      if (ownerEmail !== ADMIN_EMAIL) {
        notifyEmail(db, ADMIN_EMAIL, 'New booking on the portal',
          `${booking.listingName} booked by ${auth.user.email}. Booking ID ${id}.`, 'booking', '/admin/bookings');
      }
      return send(res, 201, { booking });
    }
    if (parts[0] === 'bookings' && parts.length === 3 && parts[2] === 'cancel' && method === 'POST') {
      const auth = requireAuth(req, res); if (!auth) return;
      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(parts[1]);
      if (!booking) return fail(res, 404, 'Booking not found.');
      const allowed = auth.user.role === 'admin' || booking.user_id === auth.user.id || (booking.owner_id && booking.owner_id === auth.user.id);
      if (!allowed) return fail(res, 403, 'You do not have permission to cancel this booking.');
      if (!canTransition(booking.status, 'cancelled')) return fail(res, 400, `Cannot change a ${booking.status} booking to cancelled.`);
      db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(booking.id);
      notifyEmail(db, booking.customer_email, 'Booking cancelled',
        `Your booking ${booking.id} for ${booking.listing_name} was cancelled.`, 'booking', '/bookings');
      notifyEmail(db, booking.owner_email, 'Booking cancelled',
        `Booking ${booking.id} for ${booking.listing_name} was cancelled.`, 'booking',
        booking.owner_email === ADMIN_EMAIL ? '/admin/bookings' : '/business/bookings');
      return send(res, 200, { booking: bookingOut(db.prepare('SELECT * FROM bookings WHERE id = ?').get(booking.id)) });
    }
    if (parts[0] === 'bookings' && parts.length === 3 && parts[2] === 'status' && method === 'POST') {
      const auth = requireAuth(req, res, ['business', 'admin']); if (!auth) return;
      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(parts[1]);
      if (!booking) return fail(res, 404, 'Booking not found.');
      if (auth.user.role === 'business' && booking.owner_id !== auth.user.id) {
        return fail(res, 403, 'You can only update bookings for your own listings.');
      }
      const status = body.status;
      if (!canTransition(booking.status, status)) return fail(res, 400, `Cannot change a ${booking.status} booking to ${status}.`);
      db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status, booking.id);
      notifyEmail(db, booking.customer_email,
        status === 'cancelled' ? 'Booking cancelled' : 'Booking status updated',
        `Booking ${booking.id} for ${booking.listing_name} is now ${status}.`, 'booking', '/bookings');
      if (status === 'cancelled') {
        notifyEmail(db, booking.owner_email, 'Booking cancelled',
          `Booking ${booking.id} for ${booking.listing_name} was cancelled.`, 'booking',
          booking.owner_email === ADMIN_EMAIL ? '/admin/bookings' : '/business/bookings');
      }
      return send(res, 200, { booking: bookingOut(db.prepare('SELECT * FROM bookings WHERE id = ?').get(booking.id)) });
    }

    // ---------- Favourites ----------
    if (route === 'favourites' && method === 'GET') {
      const auth = requireAuth(req, res); if (!auth) return;
      const rows = db.prepare('SELECT kind,item_id FROM favourites WHERE user_id = ?').all(auth.user.id);
      return send(res, 200, {
        favourites: {
          districts: rows.filter((r) => r.kind === 'districts').map((r) => r.item_id),
          listings: rows.filter((r) => r.kind === 'listings').map((r) => r.item_id),
        },
      });
    }
    if (route === 'favourites' && method === 'POST') {
      const auth = requireAuth(req, res); if (!auth) return;
      const { kind, itemId } = body;
      if (!['districts', 'listings'].includes(kind) || typeof itemId !== 'string' || !itemId) return fail(res, 400, 'kind (districts/listings) and itemId are required.');
      const exists = kind === 'districts'
        ? db.prepare('SELECT id FROM districts WHERE id = ?').get(itemId)
        : db.prepare("SELECT id FROM listings WHERE id = ? AND (status = 'approved' OR owner_id = ?)").get(itemId, auth.user.id);
      if (!exists) return fail(res, 404, 'Item not found.');
      db.prepare('INSERT OR IGNORE INTO favourites (user_id,kind,item_id,created_at) VALUES (?,?,?,?)')
        .run(auth.user.id, kind, itemId, nowISO());
      return send(res, 201, { ok: true });
    }
    if (parts[0] === 'favourites' && parts.length === 3 && method === 'DELETE') {
      const auth = requireAuth(req, res); if (!auth) return;
      db.prepare('DELETE FROM favourites WHERE user_id = ? AND kind = ? AND item_id = ?')
        .run(auth.user.id, parts[1], parts[2]);
      return send(res, 200, { ok: true });
    }

    // ---------- Reviews ----------
    if (route === 'reviews' && method === 'POST') {
      const auth = requireAuth(req, res, ['user']); if (!auth) return;
      const listing = db.prepare("SELECT * FROM listings WHERE id = ? AND status = 'approved'").get(body.listingId || '');
      if (!listing) return fail(res, 404, 'Listing not found.');
      const rating = Number(body.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return fail(res, 400, 'Rating must be between 1 and 5.');
      if (typeof body.text !== 'string' || !body.text.trim()) return fail(res, 400, 'Please write a review.');
      const text = body.text.trim().slice(0, 1000);
      const existing = db.prepare('SELECT * FROM reviews WHERE user_id = ? AND listing_id = ?').get(auth.user.id, listing.id);
      const review = tx(() => {
        const fresh = db.prepare('SELECT * FROM listings WHERE id = ?').get(listing.id);
        let reviewId;
        if (existing) {
          reviewId = existing.id;
          const total = fresh.rating * fresh.reviews_count - existing.rating + rating;
          const avg = fresh.reviews_count > 0 ? total / fresh.reviews_count : rating;
          db.prepare('UPDATE reviews SET rating = ?, text = ?, created_at = ? WHERE id = ?')
            .run(rating, text, nowISO().slice(0, 10), existing.id);
          db.prepare('UPDATE listings SET rating = ? WHERE id = ?').run(Math.round(avg * 10) / 10, listing.id);
        } else {
          reviewId = newId('r');
          const count = fresh.reviews_count + 1;
          const avg = (fresh.rating * fresh.reviews_count + rating) / count;
          db.prepare('INSERT INTO reviews (id,user_id,listing_id,author,rating,text,created_at) VALUES (?,?,?,?,?,?,?)')
            .run(reviewId, auth.user.id, listing.id, auth.user.name, rating, text, nowISO().slice(0, 10));
          db.prepare('UPDATE listings SET rating = ?, reviews_count = ? WHERE id = ?')
            .run(Math.round(avg * 10) / 10, count, listing.id);
        }
        return reviewOut(db.prepare('SELECT * FROM reviews WHERE id = ?').get(reviewId));
      });
      if (listing.owner_email !== auth.user.email) {
        notifyEmail(db, listing.owner_email, existing ? 'Review updated' : 'New review received',
          `${auth.user.name} rated ${listing.name} ${rating} star(s): “${text}”`, 'review', '/business/listings');
      }
      return send(res, existing ? 200 : 201, { review });
    }

    // ---------- Trip planner ----------
    if (route === 'planner' && method === 'GET') {
      const auth = requireAuth(req, res); if (!auth) return;
      const rows = db.prepare('SELECT * FROM planner_items WHERE user_id = ? ORDER BY updated_at DESC').all(auth.user.id);
      return send(res, 200, { planner: rows[0] ? plannerOut(rows[0]) : null, items: rows.map(plannerOut) });
    }
    if (route === 'planner' && method === 'POST') {
      const auth = requireAuth(req, res); if (!auth) return;
      const existing = db.prepare('SELECT * FROM planner_items WHERE user_id = ? ORDER BY updated_at DESC').get(auth.user.id);
      if (body.districts != null && !isStringArray(body.districts)) return fail(res, 400, 'Districts must be a list of district names.');
      if (Array.isArray(body.districts) && body.districts.some((d) => !districtExists(d))) return fail(res, 400, 'Please choose valid Karnataka districts.');
      if (body.days != null && !(Number.isInteger(Number(body.days)) && Number(body.days) >= 1 && Number(body.days) <= 60)) return fail(res, 400, 'Days must be a whole number between 1 and 60.');
      if (body.travellers != null && !(Number.isInteger(Number(body.travellers)) && Number(body.travellers) >= 1 && Number(body.travellers) <= 50)) return fail(res, 400, 'Travellers must be a whole number between 1 and 50.');
      if (body.budget != null && !(Number.isFinite(Number(body.budget)) && Number(body.budget) >= 0)) return fail(res, 400, 'Budget must be ₹0 or more.');
      if (body.title != null && typeof body.title !== 'string') return fail(res, 400, 'Title must be text.');
      if (body.notes != null && typeof body.notes !== 'string') return fail(res, 400, 'Notes must be text.');
      const districts = Array.isArray(body.districts) ? body.districts.map((d) => d.trim()) : parseJson(existing?.districts, []);
      const days = body.days != null ? Number(body.days) : (existing?.days || 3);
      const travellers = body.travellers != null ? Number(body.travellers) : (existing?.travellers || 2);
      const style = ['budget', 'comfort', 'premium'].includes(body.style) ? body.style : (existing?.style || 'comfort');
      if (existing) {
        db.prepare('UPDATE planner_items SET title = ?, districts = ?, days = ?, travellers = ?, style = ?, budget = ?, notes = ?, updated_at = ? WHERE id = ?')
          .run(body.title?.trim() ? body.title.trim().slice(0, 120) : existing.title,
            JSON.stringify(districts), days, travellers, style,
            body.budget != null ? Math.round(Number(body.budget)) : existing.budget,
            body.notes != null ? body.notes : existing.notes, nowISO(), existing.id);
        return send(res, 200, { planner: plannerOut(db.prepare('SELECT * FROM planner_items WHERE id = ?').get(existing.id)) });
      }
      const id = newId('plan');
      db.prepare(`INSERT INTO planner_items (id,user_id,title,districts,days,travellers,style,budget,notes,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .run(id, auth.user.id, body.title?.trim() ? body.title.trim().slice(0, 120) : 'My Trip Plan', JSON.stringify(districts), days, travellers, style,
          body.budget != null ? Math.round(Number(body.budget)) : null, body.notes || '', nowISO());
      return send(res, 201, { planner: plannerOut(db.prepare('SELECT * FROM planner_items WHERE id = ?').get(id)) });
    }
    if (parts[0] === 'planner' && parts.length === 2 && method === 'DELETE') {
      const auth = requireAuth(req, res); if (!auth) return;
      db.prepare('DELETE FROM planner_items WHERE id = ? AND user_id = ?').run(parts[1], auth.user.id);
      return send(res, 200, { ok: true });
    }

    // ---------- Notifications ----------
    if (route === 'notifications' && method === 'GET') {
      const auth = requireAuth(req, res); if (!auth) return;
      const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60').all(auth.user.id);
      const notifications = rows.map((n) => notificationOut(n, auth.user.email));
      const unreadCount = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0').get(auth.user.id).c;
      return send(res, 200, { notifications, unreadCount });
    }
    if (route === 'notifications/read-all' && method === 'POST') {
      const auth = requireAuth(req, res); if (!auth) return;
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(auth.user.id);
      return send(res, 200, { ok: true });
    }
    if (parts[0] === 'notifications' && parts.length === 3 && parts[2] === 'read' && method === 'POST') {
      const auth = requireAuth(req, res); if (!auth) return;
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(parts[1], auth.user.id);
      return send(res, 200, { ok: true });
    }
    if (route === 'notifications' && method === 'DELETE') {
      const auth = requireAuth(req, res); if (!auth) return;
      db.prepare('DELETE FROM notifications WHERE user_id = ?').run(auth.user.id);
      return send(res, 200, { ok: true });
    }

    // ---------- Business listings CRUD ----------
    if (route === 'business/listings' && method === 'GET') {
      const auth = requireAuth(req, res, ['business']); if (!auth) return;
      const rows = db.prepare('SELECT * FROM listings WHERE owner_id = ? ORDER BY created_at DESC').all(auth.user.id);
      return send(res, 200, { listings: rows.map(listingOut) });
    }
    if (route === 'listings' && method === 'POST') {
      const auth = requireAuth(req, res, ['business']); if (!auth) return;
      const kyc = db.prepare("SELECT id FROM kyc WHERE user_id = ? AND status = 'approved'").get(auth.user.id);
      if (!kyc) return fail(res, 403, 'Please complete KYC and wait for admin approval before adding a listing.');
      const errors = validateListingInput(body);
      if (errors.length) return fail(res, 400, errors.join(' '), { errors });
      const id = `${slugify(body.name)}-${Date.now().toString(36)}`;
      const districtRow = db.prepare('SELECT lat,lng FROM districts WHERE name = ?').get(body.district);
      db.prepare(`INSERT INTO listings (id,owner_id,owner_email,name,type,district,price,unit,rating,reviews_count,description,capacity,phone,emoji,features,lat,lng,verified,status,created_at)
        VALUES (?,?,?,?,?,?,?,?,4.5,0,?,?,?,?,?,?,?,0,'pending',?)`)
        .run(id, auth.user.id, auth.user.email, String(body.name).trim(), body.type, String(body.district).trim(),
          Math.round(Number(body.price)), unitFor[body.type], String(body.description).trim(),
          Math.max(1, Number(body.capacity) || 10), String(body.phone || '').trim(), body.emoji || '📍',
          JSON.stringify(Array.isArray(body.features) ? body.features.map((f) => f.trim()) : []),
          body.lat != null ? Number(body.lat) : districtRow?.lat ?? null,
          body.lng != null ? Number(body.lng) : districtRow?.lng ?? null, nowISO());
      notifyEmail(db, ADMIN_EMAIL, 'New listing pending approval',
        `${String(body.name).trim()} (${body.district}) was submitted by ${auth.user.email} and needs approval.`, 'listing', '/admin/approvals');
      return send(res, 201, { listing: listingOut(db.prepare('SELECT * FROM listings WHERE id = ?').get(id)) });
    }
    if (parts[0] === 'listings' && parts.length === 2 && method === 'PUT') {
      const auth = requireAuth(req, res, ['business']); if (!auth) return;
      const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(parts[1]);
      if (!listing) return fail(res, 404, 'Listing not found.');
      if (listing.owner_id !== auth.user.id) return fail(res, 403, 'You can only edit your own listings.');
      const merged = { ...listingOut(listing), ...body };
      const errors = validateListingInput(merged);
      if (errors.length) return fail(res, 400, errors.join(' '), { errors });
      // Any owner edit needs fresh admin approval before it is public again.
      db.prepare(`UPDATE listings SET name=?,type=?,district=?,price=?,unit=?,description=?,capacity=?,phone=?,emoji=?,features=?,lat=?,lng=?,status='pending',verified=0 WHERE id=?`)
        .run(String(merged.name).trim(), merged.type, String(merged.district).trim(), Math.round(Number(merged.price)),
          unitFor[merged.type], String(merged.description).trim(), Math.max(1, Number(merged.capacity) || 10),
          String(merged.phone || '').trim(), merged.emoji || '📍',
          JSON.stringify(Array.isArray(merged.features) ? merged.features.map((f) => String(f).trim()) : []),
          merged.lat != null ? Number(merged.lat) : null,
          merged.lng != null ? Number(merged.lng) : null, listing.id);
      notifyEmail(db, ADMIN_EMAIL, 'Listing updated — approval needed',
        `${String(merged.name).trim()} was edited by ${auth.user.email} and needs re-approval.`, 'listing', '/admin/approvals');
      return send(res, 200, { listing: listingOut(db.prepare('SELECT * FROM listings WHERE id = ?').get(listing.id)) });
    }
    if (parts[0] === 'listings' && parts.length === 2 && method === 'DELETE') {
      const auth = requireAuth(req, res, ['business', 'admin']); if (!auth) return;
      const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(parts[1]);
      if (!listing) return fail(res, 404, 'Listing not found.');
      if (auth.user.role === 'business' && listing.owner_id !== auth.user.id) {
        return fail(res, 403, 'You can only delete your own listings.');
      }
      db.prepare('DELETE FROM listings WHERE id = ?').run(listing.id);
      return send(res, 200, { ok: true });
    }

    // ---------- Business KYC ----------
    if (route === 'kyc' && method === 'GET') {
      const auth = requireAuth(req, res, ['business', 'admin']); if (!auth) return;
      const rows = auth.user.role === 'admin'
        ? db.prepare('SELECT * FROM kyc ORDER BY submitted_at DESC').all()
        : db.prepare('SELECT * FROM kyc WHERE user_id = ? ORDER BY submitted_at DESC').all(auth.user.id);
      return send(res, 200, { kyc: rows.map(kycOut) });
    }
    if (route === 'kyc' && method === 'POST') {
      const auth = requireAuth(req, res, ['business']); if (!auth) return;
      const errors = [];
      if (typeof body.businessName !== 'string' || body.businessName.trim().length < 3) errors.push('Business name is required.');
      if (typeof body.ownerName !== 'string' || body.ownerName.trim().length < 3) errors.push('Owner name is required.');
      if (body.businessType != null && typeof body.businessType !== 'string') errors.push('Business type must be text.');
      if (body.district != null && typeof body.district !== 'string') errors.push('District must be text.');
      else if (body.district && !districtExists(body.district)) errors.push('Please choose a valid Karnataka district.');
      if (!/^X{5}[0-9]{4}X$/.test(String(body.panMasked || ''))) errors.push('PAN must be submitted masked only (demo format XXXXX1234X).');
      if (!/^X{4} X{4} [0-9]{4}$/.test(String(body.aadhaarMasked || ''))) errors.push('Aadhaar must be submitted masked only (demo format XXXX XXXX 9012).');
      if (errors.length) return fail(res, 400, errors.join(' '), { errors });
      const id = newId('kyc');
      tx(() => {
        db.prepare('DELETE FROM kyc WHERE user_id = ?').run(auth.user.id);
        db.prepare(`INSERT INTO kyc (id,user_id,email,business_name,owner_name,business_type,district,pan_masked,aadhaar_masked,status,submitted_at)
          VALUES (?,?,?,?,?,?,?,?,?,'pending',?)`)
          .run(id, auth.user.id, auth.user.email, body.businessName.trim(), body.ownerName.trim(),
            body.businessType?.trim() || 'Homestay', body.district?.trim() || '', body.panMasked, body.aadhaarMasked, nowISO().slice(0, 10));
      });
      notifyEmail(db, ADMIN_EMAIL, 'New KYC submission',
        `${String(body.businessName).trim()} (${auth.user.email}) submitted KYC for review.`, 'kyc', '/admin/approvals');
      return send(res, 201, { kyc: kycOut(db.prepare('SELECT * FROM kyc WHERE id = ?').get(id)) });
    }

    // ---------- Admin ----------
    const validateDistrict = (d) => {
      const errors = [];
      if (typeof d.name !== 'string' || d.name.trim().length < 3) errors.push('District name is required.');
      if (typeof d.region !== 'string' || !d.region.trim()) errors.push('Region is required.');
      if (!isStringArray(d.places)) errors.push('Add at least one famous place.');
      if (d.themes != null && !isStringArray(d.themes) && !(Array.isArray(d.themes) && d.themes.length === 0)) errors.push('Themes must be a list of text items.');
      if (typeof d.description !== 'string' || d.description.trim().length < 15) errors.push('Description should be at least 15 characters.');
      if (d.bestSeason != null && typeof d.bestSeason !== 'string') errors.push('Best season must be text.');
      if (d.safetyTip != null && typeof d.safetyTip !== 'string') errors.push('Safety tip must be text.');
      if (d.lat != null && !(Number.isFinite(Number(d.lat)) && Number(d.lat) >= -90 && Number(d.lat) <= 90)) errors.push('Latitude must be between -90 and 90.');
      if (d.lng != null && !(Number.isFinite(Number(d.lng)) && Number(d.lng) >= -180 && Number(d.lng) <= 180)) errors.push('Longitude must be between -180 and 180.');
      return errors;
    };
    const validateTrip = (tr) => {
      const errors = [];
      if (typeof tr.title !== 'string' || tr.title.trim().length < 5) errors.push('Trip title is required.');
      if (!(Number.isInteger(Number(tr.days)) && Number(tr.days) >= 1 && Number(tr.days) <= 60)) errors.push('Days must be a whole number between 1 and 60.');
      if (!(Number.isFinite(Number(tr.price)) && Math.round(Number(tr.price)) >= 1)) errors.push('Price per person must be more than ₹0.');
      if (typeof tr.description !== 'string' || tr.description.trim().length < 20) errors.push('Description should be at least 20 characters.');
      if (tr.districts != null && !isStringArray(tr.districts) && !(Array.isArray(tr.districts) && tr.districts.length === 0)) errors.push('Districts must be a list of district names.');
      else if (Array.isArray(tr.districts) && tr.districts.some((d) => !districtExists(d))) errors.push('Please choose valid Karnataka districts.');
      if (tr.emoji != null && typeof tr.emoji !== 'string') errors.push('Emoji must be text.');
      if (tr.published != null && typeof tr.published !== 'boolean') errors.push('Published must be true or false.');
      return errors;
    };
    if (route === 'admin/analytics' && method === 'GET') {
      const auth = requireAuth(req, res, ['admin']); if (!auth) return;
      const one = (sql, ...args) => db.prepare(sql).get(...args).c;
      const revenue = db.prepare("SELECT COALESCE(SUM(total),0) AS c FROM bookings WHERE status IN ('confirmed','completed')").get().c;
      const byStatus = db.prepare('SELECT status, COUNT(*) AS c FROM bookings GROUP BY status').all();
      const byDistrict = db.prepare('SELECT district, COUNT(*) AS c FROM bookings GROUP BY district ORDER BY c DESC LIMIT 6').all();
      const byType = db.prepare('SELECT type, COUNT(*) AS c FROM listings GROUP BY type').all();
      return send(res, 200, {
        analytics: {
          districts: one('SELECT COUNT(*) AS c FROM districts'),
          listingsApproved: one("SELECT COUNT(*) AS c FROM listings WHERE status = 'approved'"),
          listingsTotal: one('SELECT COUNT(*) AS c FROM listings'),
          listingsPending: one("SELECT COUNT(*) AS c FROM listings WHERE status = 'pending'"),
          bookings: one('SELECT COUNT(*) AS c FROM bookings'),
          revenue,
          tripsPublished: one('SELECT COUNT(*) AS c FROM trips WHERE published = 1'),
          kycPending: one("SELECT COUNT(*) AS c FROM kyc WHERE status = 'pending'"),
          users: one('SELECT COUNT(*) AS c FROM users'),
          bookingsByStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.c])),
          bookingsByDistrict: byDistrict.map((r) => ({ label: r.district, value: r.c })),
          listingsByType: byType.map((r) => ({ label: r.type, value: r.c })),
        },
      });
    }
    if (parts[0] === 'admin' && parts[1] === 'listings' && parts.length === 4 && parts[3] === 'status' && method === 'POST') {
      const auth = requireAuth(req, res, ['admin']); if (!auth) return;
      const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(parts[2]);
      if (!listing) return fail(res, 404, 'Listing not found.');
      if (!['approved', 'rejected', 'pending'].includes(body.status)) return fail(res, 400, 'Status must be approved, rejected or pending.');
      if (body.status === 'approved' && listing.owner_id
        && !db.prepare("SELECT id FROM kyc WHERE user_id = ? AND status = 'approved'").get(listing.owner_id)) {
        return fail(res, 400, 'This business has no approved KYC yet. Approve KYC first, then the listing.');
      }
      db.prepare("UPDATE listings SET status = ?, verified = CASE WHEN ? = 'approved' THEN 1 ELSE 0 END WHERE id = ?")
        .run(body.status, body.status, listing.id);
      notifyEmail(db, listing.owner_email,
        body.status === 'approved' ? 'Listing approved' : body.status === 'pending' ? 'Listing pending review' : 'Listing rejected',
        body.status === 'approved'
          ? `${listing.name} is approved and now visible to tourists.`
          : body.status === 'pending'
            ? `${listing.name} is pending admin review.`
            : `${listing.name} was not approved. Please review the details and submit again.`,
        'listing', '/business/listings');
      return send(res, 200, { listing: listingOut(db.prepare('SELECT * FROM listings WHERE id = ?').get(listing.id)) });
    }
    if (parts[0] === 'admin' && parts[1] === 'kyc' && parts.length === 4 && parts[3] === 'status' && method === 'POST') {
      const auth = requireAuth(req, res, ['admin']); if (!auth) return;
      const entry = db.prepare('SELECT * FROM kyc WHERE id = ?').get(parts[2]);
      if (!entry) return fail(res, 404, 'KYC record not found.');
      if (!['approved', 'rejected', 'pending'].includes(body.status)) return fail(res, 400, 'Status must be approved, rejected or pending.');
      db.prepare('UPDATE kyc SET status = ? WHERE id = ?').run(body.status, entry.id);
      notifyEmail(db, entry.email,
        body.status === 'approved' ? 'KYC approved' : body.status === 'pending' ? 'KYC pending review' : 'KYC rejected',
        body.status === 'approved'
          ? `KYC for ${entry.business_name} is approved. Your business is verified.`
          : body.status === 'pending'
            ? `KYC for ${entry.business_name} is pending admin review.`
            : `KYC for ${entry.business_name} was not approved. Please check the details and submit again.`,
        'kyc', '/business/kyc');
      return send(res, 200, { kyc: kycOut(db.prepare('SELECT * FROM kyc WHERE id = ?').get(entry.id)) });
    }
    if (route === 'admin/districts' && method === 'POST') {
      const auth = requireAuth(req, res, ['admin']); if (!auth) return;
      const candidate = { region: 'South Karnataka', themes: [], bestSeason: 'Oct–Feb',
        safetyTip: 'Follow local guidance and dial 112 in an emergency.', ...body };
      const errors = validateDistrict(candidate);
      if (errors.length) return fail(res, 400, errors.join(' '), { errors });
      const id = `d-${slugify(candidate.name)}`;
      try {
        db.prepare(`INSERT INTO districts (id,name,region,themes,places,best_season,description,safety,lat,lng) VALUES (?,?,?,?,?,?,?,?,?,?)`)
          .run(id, candidate.name.trim(), candidate.region.trim(),
            JSON.stringify((candidate.themes || []).map((x) => x.trim())), JSON.stringify(candidate.places.map((x) => x.trim())),
            candidate.bestSeason || 'Oct–Feb', candidate.description.trim(),
            candidate.safetyTip || 'Follow local guidance and dial 112 in an emergency.',
            candidate.lat != null ? Number(candidate.lat) : null, candidate.lng != null ? Number(candidate.lng) : null);
      } catch { return fail(res, 400, 'A district with this name already exists.'); }
      return send(res, 201, { district: districtOut(db.prepare('SELECT * FROM districts WHERE id = ?').get(id)) });
    }
    if (parts[0] === 'admin' && parts[1] === 'districts' && parts.length === 3 && method === 'PUT') {
      const auth = requireAuth(req, res, ['admin']); if (!auth) return;
      const row = db.prepare('SELECT * FROM districts WHERE id = ?').get(parts[2]);
      if (!row) return fail(res, 404, 'District not found.');
      const merged = { ...districtOut(row), ...body };
      const errors = validateDistrict(merged);
      if (errors.length) return fail(res, 400, errors.join(' '), { errors });
      try {
        db.prepare(`UPDATE districts SET name=?,region=?,themes=?,places=?,best_season=?,description=?,safety=?,lat=?,lng=? WHERE id=?`)
          .run(merged.name.trim(), merged.region.trim(), JSON.stringify((merged.themes || []).map((x) => x.trim())),
            JSON.stringify(merged.places.map((x) => x.trim())), merged.bestSeason || 'Oct–Feb', merged.description.trim(),
            merged.safetyTip || '', merged.lat != null ? Number(merged.lat) : null,
            merged.lng != null ? Number(merged.lng) : null, row.id);
      } catch { return fail(res, 400, 'A district with this name already exists.'); }
      return send(res, 200, { district: districtOut(db.prepare('SELECT * FROM districts WHERE id = ?').get(row.id)) });
    }
    if (route === 'admin/trips' && method === 'POST') {
      const auth = requireAuth(req, res, ['admin']); if (!auth) return;
      const errors = validateTrip(body);
      if (errors.length) return fail(res, 400, errors.join(' '), { errors });
      const id = newId('t');
      db.prepare('INSERT INTO trips (id,title,days,price,districts,description,emoji,published) VALUES (?,?,?,?,?,?,?,?)')
        .run(id, body.title.trim(), Number(body.days), Math.round(Number(body.price)),
          JSON.stringify((body.districts || []).map((d) => d.trim())), body.description.trim(), body.emoji || '🧳',
          body.published ? 1 : 0);
      if (body.published) {
        notifyRole(db, 'tourist', 'New curated trip published',
          `${String(body.title).trim()} is now available to book on the portal.`, 'trip', '/trips');
      }
      return send(res, 201, { trip: tripOut(db.prepare('SELECT * FROM trips WHERE id = ?').get(id)) });
    }
    if (parts[0] === 'admin' && parts[1] === 'trips' && parts.length === 3 && method === 'PUT') {
      const auth = requireAuth(req, res, ['admin']); if (!auth) return;
      const row = db.prepare('SELECT * FROM trips WHERE id = ?').get(parts[2]);
      if (!row) return fail(res, 404, 'Trip not found.');
      const merged = { ...tripOut(row), ...body };
      const errors = validateTrip(merged);
      if (errors.length) return fail(res, 400, errors.join(' '), { errors });
      const newlyPublished = merged.published && !row.published;
      db.prepare('UPDATE trips SET title=?,days=?,price=?,districts=?,description=?,emoji=?,published=? WHERE id=?')
        .run(merged.title.trim(), Number(merged.days), Math.round(Number(merged.price)),
          JSON.stringify((merged.districts || []).map((d) => d.trim())), merged.description.trim(),
          merged.emoji || '🧳', merged.published ? 1 : 0, row.id);
      if (newlyPublished) {
        notifyRole(db, 'tourist', 'New curated trip published',
          `${String(merged.title).trim()} is now available to book on the portal.`, 'trip', '/trips');
      }
      return send(res, 200, { trip: tripOut(db.prepare('SELECT * FROM trips WHERE id = ?').get(row.id)) });
    }
    if (parts[0] === 'admin' && parts[1] === 'trips' && parts.length === 3 && method === 'DELETE') {
      const auth = requireAuth(req, res, ['admin']); if (!auth) return;
      db.prepare('DELETE FROM trips WHERE id = ?').run(parts[2]);
      return send(res, 200, { ok: true });
    }

    return fail(res, 404, 'API route not found.');
  }

  const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.map': 'application/json',
  };
  function serveStatic(req, res, url) {
    const indexFile = path.join(DIST_DIR, 'index.html');
    if (!fs.existsSync(indexFile)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Frontend build not found. Run "npm run build" first, then "npm start". For development use "npm run server" + "npm run dev".');
    }
    const decoded = safeDecode(url.pathname);
    const requested = decoded === null ? '' : path.resolve(DIST_DIR, `.${decoded}`);
    const headers = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };
    if (requested && (requested === DIST_DIR || requested.startsWith(DIST_DIR + path.sep))
      && fs.existsSync(requested) && fs.statSync(requested).isFile()) {
      res.writeHead(200, { ...headers, 'Content-Type': MIME[path.extname(requested)] || 'application/octet-stream' });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(requested).pipe(res);
    }
    // SPA fallback for React Router paths.
    res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(indexFile).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/') || url.pathname === '/api') {
        await handleApi(req, res, url);
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        serveStatic(req, res, url);
      } else {
        fail(res, 404, 'Not found.');
      }
    } catch (err) {
      console.error(err);
      if (!res.headersSent) fail(res, 500, 'Server error. Please try again.');
      else res.end();
    }
  });
  return server;
}
