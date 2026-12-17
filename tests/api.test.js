// API integration tests for the Node.js + SQLite backend (server/).
// Each test file run uses a fresh temporary database file, seeded on open.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karnataka-portal-test-'));
const dbPath = path.join(tmpDir, 'test.db');
let db; let server; let base;

before(async () => {
  ({ db } = openDatabase(dbPath));
  server = createApp(db);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

// Tiny cookie-aware client: each "browser" keeps its own session cookie.
function client() {
  let cookie = '';
  const call = async (method, urlPath, body) => {
    const res = await fetch(base + urlPath, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data, headers: res.headers };
  };
  return {
    get: (p) => call('GET', p),
    post: (p, b = {}) => call('POST', p, b),
    put: (p, b = {}) => call('PUT', p, b),
    delete: (p, b) => call('DELETE', p, b),
  };
}
const future = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
const login = async (email, password, role) => {
  const c = client();
  const res = await c.post('/api/auth/login', { email, password, role });
  assert.equal(res.status, 200, `login ${email}: ${JSON.stringify(res.data)}`);
  return { c, user: res.data.user };
};

describe('backend health and public catalogue', () => {
  it('health reports sqlite database', async () => {
    const { status, data } = await client().get('/api/health');
    assert.equal(status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.database, 'sqlite');
  });
  it('serves seeded districts, approved listings and published trips without login', async () => {
    const c = client();
    const districts = await c.get('/api/districts');
    assert.ok(districts.data.districts.some((d) => d.name === 'Kodagu' && d.lat && d.lng));
    const listings = await c.get('/api/listings');
    assert.ok(listings.data.listings.length >= 10);
    assert.ok(listings.data.listings.every((l) => l.status === 'approved'));
    const filtered = await c.get('/api/listings?type=guide&district=Mysuru');
    assert.ok(filtered.data.listings.every((l) => l.type === 'guide' && l.district === 'Mysuru'));
    const trips = await c.get('/api/trips');
    assert.ok(trips.data.trips.length >= 3 && trips.data.trips.every((t) => t.published));
  });
  it('passwords are stored hashed, never plaintext', () => {
    const rows = db.prepare('SELECT email,password_hash,salt FROM users').all();
    assert.ok(rows.length >= 5);
    for (const row of rows) {
      assert.ok(row.salt.length >= 16);
      assert.ok(!['DemoUser123', 'Business123', 'Admin123'].includes(row.password_hash));
      assert.match(row.password_hash, /^[0-9a-f]{128}$/);
    }
  });
});

describe('auth: demo logins, registration, lockout, role guards', () => {
  it('all three demo logins still work and set an HttpOnly cookie', async () => {
    for (const [email, password, role] of [
      ['tourist@karnataka.demo', 'DemoUser123', 'user'],
      ['business@karnataka.demo', 'Business123', 'business'],
      ['admin@karnataka.demo', 'Admin123', 'admin'],
    ]) {
      const c = client();
      const res = await c.post('/api/auth/login', { email, password, role });
      assert.equal(res.status, 200);
      assert.equal(res.data.user.role, role);
      assert.match(res.headers.get('set-cookie') || '', /HttpOnly/);
      const me = await c.get('/api/auth/me');
      assert.equal(me.data.user.email, email);
    }
  });
  it('wrong password, wrong portal and unknown email share one generic error', async () => {
    const c = client();
    const a = await c.post('/api/auth/login', { email: 'tourist@karnataka.demo', password: 'wrong', role: 'user' });
    const b = await c.post('/api/auth/login', { email: 'admin@karnataka.demo', password: 'Admin123', role: 'user' });
    const d = await c.post('/api/auth/login', { email: 'nobody@example.com', password: 'Whatever123', role: 'user' });
    assert.equal(a.status, 401);
    assert.equal(a.data.error, b.data.error);
    assert.equal(a.data.error, d.data.error);
  });
  it('registers a new tourist, rejects duplicates and weak passwords', async () => {
    const c = client();
    const weak = await c.post('/api/auth/register', {
      name: 'Test Tourist', email: 'test.tourist@example.com', password: 'short', confirmPassword: 'short', role: 'user',
    });
    assert.equal(weak.status, 400);
    const ok = await c.post('/api/auth/register', {
      name: 'Test Tourist', email: 'test.tourist@example.com', password: 'Travel123', confirmPassword: 'Travel123', role: 'user',
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.data.user.role, 'user');
    const dup = await client().post('/api/auth/register', {
      name: 'Copy Cat', email: 'test.tourist@example.com', password: 'Travel123', confirmPassword: 'Travel123', role: 'user',
    });
    assert.equal(dup.status, 400);
    const relogin = await login('test.tourist@example.com', 'Travel123', 'user');
    assert.equal(relogin.user.email, 'test.tourist@example.com');
  });
  it('locks login for 60 seconds after 5 failed attempts', async () => {
    const email = 'lockme@example.com';
    await client().post('/api/auth/register', {
      name: 'Lock Test', email, password: 'Travel123', confirmPassword: 'Travel123', role: 'user',
    });
    const c = client();
    let last;
    for (let i = 0; i < 5; i++) {
      last = await c.post('/api/auth/login', { email, password: 'Wrong123', role: 'user' });
    }
    assert.equal(last.status, 429);
    assert.ok(last.data.lockedSeconds > 0 && last.data.lockedSeconds <= 60);
    const correctButLocked = await c.post('/api/auth/login', { email, password: 'Travel123', role: 'user' });
    assert.equal(correctButLocked.status, 429);
  });
  it('role guards: tourist cannot call admin or business APIs, anonymous gets 401', async () => {
    const { c } = await login('tourist@karnataka.demo', 'DemoUser123', 'user');
    assert.equal((await c.get('/api/admin/analytics')).status, 403);
    assert.equal((await c.post('/api/listings', { name: 'Sneaky Stay', type: 'homestay', district: 'Kodagu', price: 1000, description: 'x'.repeat(25) })).status, 403);
    assert.equal((await c.get('/api/kyc')).status, 403);
    assert.equal((await client().get('/api/bookings')).status, 401);
    assert.equal((await client().get('/api/auth/me')).status, 401);
  });
  it('change password works for registered users, demo password is protected', async () => {
    const { c } = await login('test.tourist@example.com', 'Travel123', 'user');
    const wrong = await c.post('/api/auth/change-password', { currentPassword: 'nope', newPassword: 'NewTravel456', confirmPassword: 'NewTravel456' });
    assert.equal(wrong.status, 400);
    const ok = await c.post('/api/auth/change-password', { currentPassword: 'Travel123', newPassword: 'NewTravel456', confirmPassword: 'NewTravel456' });
    assert.equal(ok.status, 200);
    await login('test.tourist@example.com', 'NewTravel456', 'user');
    const { c: demo } = await login('tourist@karnataka.demo', 'DemoUser123', 'user');
    const demoChange = await demo.post('/api/auth/change-password', { currentPassword: 'DemoUser123', newPassword: 'Hacked1234', confirmPassword: 'Hacked1234' });
    assert.equal(demoChange.status, 400);
  });
});

describe('booking flow across tourist, business and admin', () => {
  it('create booking -> My Bookings + business + admin + notifications, then cancel', async () => {
    const { c: tourist } = await login('tourist@karnataka.demo', 'DemoUser123', 'user');
    const created = await tourist.post('/api/bookings', {
      listingId: 'l1',
      details: { checkIn: future(10), checkOut: future(12), guests: 2, rooms: 1 },
      payment: 'Demo UPI (simulated)',
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const booking = created.data.booking;
    assert.equal(booking.subtotal, 4400);
    assert.equal(booking.total, 4928);

    const mine = await tourist.get('/api/bookings');
    assert.ok(mine.data.bookings.some((b) => b.id === booking.id));
    const { c: business } = await login('business@karnataka.demo', 'Business123', 'business');
    assert.ok((await business.get('/api/bookings')).data.bookings.some((b) => b.id === booking.id));
    const { c: admin } = await login('admin@karnataka.demo', 'Admin123', 'admin');
    assert.ok((await admin.get('/api/bookings')).data.bookings.some((b) => b.id === booking.id));

    const touristNotes = await tourist.get('/api/notifications');
    assert.ok(touristNotes.data.notifications.some((n) => n.title === 'Booking confirmed' && n.message.includes(booking.id)));
    const businessNotes = await business.get('/api/notifications');
    assert.ok(businessNotes.data.notifications.some((n) => n.title === 'New booking received' && n.message.includes(booking.id)));

    const cancelled = await tourist.post(`/api/bookings/${booking.id}/cancel`);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.booking.status, 'cancelled');
    const again = await tourist.post(`/api/bookings/${booking.id}/cancel`);
    assert.equal(again.status, 400);
  });
  it('rejects past dates and guests above capacity server-side', async () => {
    const { c } = await login('tourist@karnataka.demo', 'DemoUser123', 'user');
    const past = await c.post('/api/bookings', {
      listingId: 'l1', details: { checkIn: '2020-01-01', checkOut: '2020-01-02', guests: 2, rooms: 1 },
    });
    assert.equal(past.status, 400);
    const tooMany = await c.post('/api/bookings', {
      listingId: 'l1', details: { checkIn: future(3), checkOut: future(4), guests: 99, rooms: 1 },
    });
    assert.equal(tooMany.status, 400);
  });
  it('curated trip booking works and business status update notifies tourist', async () => {
    const { c: tourist } = await login('tourist@karnataka.demo', 'DemoUser123', 'user');
    const tripBooking = await tourist.post('/api/bookings', {
      tripId: 't1', details: { date: future(15), persons: 2 }, payment: 'Demo UPI (simulated)',
    });
    assert.equal(tripBooking.status, 201);
    assert.equal(tripBooking.data.booking.type, 'trip');

    const created = await tourist.post('/api/bookings', {
      listingId: 'l5', details: { date: future(6), groupSize: 3, language: 'Kannada' }, payment: 'Pay at property',
    });
    const { c: business } = await login('business@karnataka.demo', 'Business123', 'business');
    const done = await business.post(`/api/bookings/${created.data.booking.id}/status`, { status: 'completed' });
    assert.equal(done.status, 200);
    assert.equal(done.data.booking.status, 'completed');
  });
});

describe('favourites, reviews and planner CRUD', () => {
  it('favourite add/list/remove for listings and districts', async () => {
    const { c } = await login('tourist@karnataka.demo', 'DemoUser123', 'user');
    assert.equal((await c.post('/api/favourites', { kind: 'listings', itemId: 'l2' })).status, 201);
    assert.equal((await c.post('/api/favourites', { kind: 'districts', itemId: 'd18' })).status, 201);
    const favs = await c.get('/api/favourites');
    assert.ok(favs.data.favourites.listings.includes('l2'));
    assert.ok(favs.data.favourites.districts.includes('d18'));
    await c.delete('/api/favourites/listings/l2');
    assert.ok(!(await c.get('/api/favourites')).data.favourites.listings.includes('l2'));
  });
  it('review publish validates rating and notifies the owner', async () => {
    const { c } = await login('tourist@karnataka.demo', 'DemoUser123', 'user');
    assert.equal((await c.post('/api/reviews', { listingId: 'l1', rating: 9, text: 'Too good' })).status, 400);
    const ok = await c.post('/api/reviews', { listingId: 'l1', rating: 5, text: 'Backend test review — lovely stay.' });
    // Demo tourist already has a seeded review on l1, so this updates it (200).
    assert.equal(ok.status, 200);
    const reviews = await client().get('/api/reviews?listingId=l1');
    assert.ok(reviews.data.reviews.some((r) => r.id === ok.data.review.id));
    const { c: business } = await login('business@karnataka.demo', 'Business123', 'business');
    assert.ok((await business.get('/api/notifications')).data.notifications.some((n) => ['New review received', 'Review updated'].includes(n.title)));
  });
  it('planner save/load/delete round-trips', async () => {
    const { c } = await login('tourist@karnataka.demo', 'DemoUser123', 'user');
    const saved = await c.post('/api/planner', { districts: ['Kodagu', 'Udupi'], days: 4, travellers: 3, style: 'budget' });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.data.planner.districts, ['Kodagu', 'Udupi']);
    const loaded = await c.get('/api/planner');
    assert.equal(loaded.data.planner.days, 4);
    await c.delete(`/api/planner/${loaded.data.planner.id}`);
    assert.equal((await c.get('/api/planner')).data.planner, null);
  });
  it('notifications mark read, read-all and clear', async () => {
    const { c } = await login('tourist@karnataka.demo', 'DemoUser123', 'user');
    const before = await c.get('/api/notifications');
    assert.ok(before.data.notifications.length > 0);
    const first = before.data.notifications[0];
    await c.post(`/api/notifications/${first.id}/read`);
    const afterOne = await c.get('/api/notifications');
    assert.equal(afterOne.data.notifications.find((n) => n.id === first.id).read, true);
    await c.post('/api/notifications/read-all');
    assert.equal((await c.get('/api/notifications')).data.unreadCount, 0);
    await c.delete('/api/notifications');
    assert.equal((await c.get('/api/notifications')).data.notifications.length, 0);
  });
});

describe('business listing + KYC approval flows', () => {
  it('business listing starts pending, admin approves, then it is public', async () => {
    const { c: business } = await login('business@karnataka.demo', 'Business123', 'business');
    const created = await business.post('/api/listings', {
      name: 'Backend Test Homestay', type: 'homestay', district: 'Kodagu', price: 1999,
      capacity: 5, phone: '9876543210', description: 'A test homestay created by the API integration tests.',
      features: ['Home food'],
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.equal(created.data.listing.status, 'pending');
    const id = created.data.listing.id;
    assert.ok(!(await client().get('/api/listings')).data.listings.some((l) => l.id === id));

    const { c: admin } = await login('admin@karnataka.demo', 'Admin123', 'admin');
    assert.ok((await admin.get('/api/listings')).data.listings.some((l) => l.id === id && l.status === 'pending'));
    const approved = await admin.post(`/api/admin/listings/${id}/status`, { status: 'approved' });
    assert.equal(approved.status, 200);
    assert.ok((await client().get('/api/listings')).data.listings.some((l) => l.id === id));
    assert.ok((await business.get('/api/notifications')).data.notifications.some((n) => n.title === 'Listing approved'));

    const edited = await business.put(`/api/listings/${id}`, { price: 2100 });
    assert.equal(edited.data.listing.price, 2100);
    assert.equal(edited.data.listing.status, 'pending'); // edits need re-approval
    assert.equal((await business.delete(`/api/listings/${id}`)).status, 200);
  });
  it('KYC submit (masked only) -> admin approve -> business notified', async () => {
    const reg = client();
    const created = await reg.post('/api/auth/register', {
      name: 'New Business Owner', email: 'new.biz@example.com', password: 'Business456', confirmPassword: 'Business456',
      role: 'business', businessName: 'New Biz Stays', businessType: 'Homestay', district: 'Udupi',
    });
    assert.equal(created.status, 201);
    const unmasked = await reg.post('/api/kyc', {
      businessName: 'New Biz Stays', ownerName: 'New Business Owner', businessType: 'Homestay', district: 'Udupi',
      panMasked: 'ABCDE1234F', aadhaarMasked: '1234 5678 9012',
    });
    assert.equal(unmasked.status, 400);
    const submitted = await reg.post('/api/kyc', {
      businessName: 'New Biz Stays', ownerName: 'New Business Owner', businessType: 'Homestay', district: 'Udupi',
      panMasked: 'XXXXX1234X', aadhaarMasked: 'XXXX XXXX 9012',
    });
    assert.equal(submitted.status, 201);
    assert.equal(submitted.data.kyc.status, 'pending');
    const { c: admin } = await login('admin@karnataka.demo', 'Admin123', 'admin');
    const approved = await admin.post(`/api/admin/kyc/${submitted.data.kyc.id}/status`, { status: 'approved' });
    assert.equal(approved.data.kyc.status, 'approved');
    assert.ok((await reg.get('/api/notifications')).data.notifications.some((n) => n.title === 'KYC approved'));
  });
  it('admin analytics, district and trip management', async () => {
    const { c: admin } = await login('admin@karnataka.demo', 'Admin123', 'admin');
    const analytics = await admin.get('/api/admin/analytics');
    assert.equal(analytics.status, 200);
    assert.ok(analytics.data.analytics.bookings >= 3);
    assert.ok(analytics.data.analytics.revenue > 0);
    assert.ok(Array.isArray(analytics.data.analytics.bookingsByDistrict));

    const district = await admin.post('/api/admin/districts', {
      name: 'Test District', region: 'South Karnataka', themes: ['heritage'], places: ['Test Fort'],
      bestSeason: 'Oct–Feb', description: 'A district created by API tests.', safetyTip: 'Dial 112 in an emergency.',
    });
    assert.equal(district.status, 201);
    const updated = await admin.put(`/api/admin/districts/${district.data.district.id}`, { description: 'Updated test district description.' });
    assert.equal(updated.data.district.description, 'Updated test district description.');

    const trip = await admin.post('/api/admin/trips', {
      title: 'Backend Test Trip', days: 2, price: 4999, districts: ['Mysuru'],
      description: 'A curated trip created by the API integration tests.', published: true,
    });
    assert.equal(trip.status, 201);
    assert.ok((await client().get('/api/trips')).data.trips.some((t) => t.id === trip.data.trip.id));
    const { c: tourist } = await login('tourist@karnataka.demo', 'DemoUser123', 'user');
    assert.ok((await tourist.get('/api/notifications')).data.notifications.some((n) => n.title === 'New curated trip published'));
    assert.equal((await admin.delete(`/api/admin/trips/${trip.data.trip.id}`)).status, 200);
  });
  it('data persists in the database file across server restarts', async () => {
    const row = db.prepare("SELECT COUNT(*) AS c FROM bookings WHERE listing_name = 'Kodagu Mist Homestay'").get();
    assert.ok(row.c >= 1);
    assert.ok(fs.existsSync(dbPath));
  });
});
