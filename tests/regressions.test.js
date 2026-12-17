// Regression tests for the Dec 2026 bug-fix pass (no UI changes).
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'karnataka-regression-'));
let db; let server; let base;
before(async () => {
  ({ db } = openDatabase(path.join(tmpDir, 'test.db')));
  server = createApp(db);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function client() {
  let cookie = '';
  const call = async (method, urlPath, body, rawBody) => {
    const res = await fetch(base + urlPath, {
      method,
      headers: {
        ...(body !== undefined || rawBody !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  return {
    get: (p) => call('GET', p),
    post: (p, b = {}) => call('POST', p, b),
    put: (p, b = {}) => call('PUT', p, b),
    delete: (p, b) => call('DELETE', p, b),
    raw: (method, p, rawBody) => call(method, p, undefined, rawBody),
  };
}
const future = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
const login = async (email, password, role) => {
  const c = client();
  assert.equal((await c.post('/api/auth/login', { email, password, role })).status, 200);
  return c;
};
const registerTourist = async (email) => {
  const c = client();
  const res = await c.post('/api/auth/register', {
    name: 'Regression Tourist', email, password: 'Travel123', confirmPassword: 'Travel123', role: 'user',
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return c;
};
const bookHomestay = (c, guests = 2, checkIn = future(40), checkOut = future(42)) =>
  c.post('/api/bookings', {
    listingId: 'l1', payment: 'Pay at property',
    details: { checkIn, checkOut, guests, rooms: 1 },
  });

describe('bug-fix regressions', () => {
  it('malformed JSON values and URLs return 400, not 500', async () => {
    const c = client();
    assert.equal((await c.raw('POST', '/api/auth/login', 'null')).status, 400);
    assert.equal((await c.raw('POST', '/api/auth/login', '[1,2]')).status, 400);
    assert.equal((await c.get('/api/districts/%E0%A4%A')).status, 400);
  });

  it('account deletion works and booking IDs never collide afterwards', async () => {
    const a = await registerTourist('del-a@example.com');
    const b = await registerTourist('del-b@example.com');
    const first = await bookHomestay(a);
    const second = await bookHomestay(b);
    assert.equal(first.status, 201, JSON.stringify(first.data));
    assert.equal(second.status, 201, JSON.stringify(second.data));
    assert.equal((await a.delete('/api/auth/account', { password: 'Travel123' })).status, 200);
    // Deleted account can no longer log in; a new booking must not reuse/collide IDs.
    assert.equal((await client().post('/api/auth/login', { email: 'del-a@example.com', password: 'Travel123', role: 'user' })).status, 401);
    const third = await bookHomestay(b, 2, future(50), future(52));
    assert.equal(third.status, 201, JSON.stringify(third.data));
    assert.notEqual(third.data.booking.id, second.data.booking.id);
    // Email reuse inherits no bookings.
    const reused = await registerTourist('del-a@example.com');
    assert.equal((await reused.get('/api/bookings')).data.bookings.length, 0);
  });

  it('overbooking beyond capacity is rejected', async () => {
    const c = await registerTourist('overbook@example.com');
    // l3 capacity is 6 guests.
    const big = await c.post('/api/bookings', {
      listingId: 'l3', details: { checkIn: future(60), checkOut: future(62), guests: 6, rooms: 2 },
    });
    assert.equal(big.status, 201, JSON.stringify(big.data));
    const extra = await c.post('/api/bookings', {
      listingId: 'l3', details: { checkIn: future(60), checkOut: future(62), guests: 1, rooms: 1 },
    });
    assert.equal(extra.status, 409);
    const farFuture = await c.post('/api/bookings', {
      listingId: 'l3', details: { checkIn: '9999-01-01', checkOut: '9999-01-03', guests: 1, rooms: 1 },
    });
    assert.equal(farFuture.status, 400);
  });

  it('listing creation needs approved KYC; edits need re-approval', async () => {
    const biz = client();
    assert.equal((await biz.post('/api/auth/register', {
      name: 'No KYC Owner', email: 'nokyc@example.com', password: 'Business123', confirmPassword: 'Business123',
      role: 'business', businessName: 'No KYC Stays', businessType: 'Homestay', district: 'Kodagu',
    })).status, 201);
    const listing = {
      name: 'Regression Homestay', type: 'homestay', district: 'Kodagu', price: 1500,
      capacity: 4, phone: '9876543210', description: 'A regression test homestay with a long enough description.',
      features: ['Home food'],
    };
    assert.equal((await biz.post('/api/listings', listing)).status, 403);
    assert.equal((await biz.post('/api/listings', { ...listing, district: 'Atlantis' })).status, 403); // KYC gate first

    const demo = await login('business@karnataka.demo', 'Business123', 'business');
    assert.equal((await demo.post('/api/listings', { ...listing, district: 'Atlantis' })).status, 400);
    assert.equal((await demo.post('/api/listings', { ...listing, price: 0.4 })).status, 400);
    const created = await demo.post('/api/listings', listing);
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const id = created.data.listing.id;
    const admin = await login('admin@karnataka.demo', 'Admin123', 'admin');
    assert.equal((await admin.post(`/api/admin/listings/${id}/status`, { status: 'approved' })).status, 200);
    const edited = await demo.put(`/api/listings/${id}`, { price: 99999 });
    assert.equal(edited.data.listing.status, 'pending');
    assert.equal(edited.data.listing.verified, false);
    assert.ok(!(await client().get('/api/listings')).data.listings.some((l) => l.id === id));
  });

  it('failed KYC resubmission keeps the approved record', async () => {
    const demo = await login('business@karnataka.demo', 'Business123', 'business');
    const bad = await demo.post('/api/kyc', {
      businessName: 'Malnad Stays', ownerName: 'Demo Owner', businessType: { x: 1 }, district: 'Kodagu',
      panMasked: 'XXXXX1234X', aadhaarMasked: 'XXXX XXXX 9012',
    });
    assert.equal(bad.status, 400);
    const mine = (await demo.get('/api/kyc')).data.kyc;
    assert.ok(mine.some((k) => k.status === 'approved'));
  });

  it('reviews update rating/count and one review per user per listing', async () => {
    const c = await registerTourist('reviewer@example.com');
    const beforeListing = (await client().get('/api/listings')).data.listings.find((l) => l.id === 'l2');
    const first = await c.post('/api/reviews', { listingId: 'l2', rating: 1, text: 'Regression review one.' });
    assert.equal(first.status, 201);
    const mid = (await client().get('/api/listings')).data.listings.find((l) => l.id === 'l2');
    assert.equal(mid.reviewsCount, beforeListing.reviewsCount + 1);
    assert.ok(mid.rating < beforeListing.rating);
    const second = await c.post('/api/reviews', { listingId: 'l2', rating: 5, text: 'Updated regression review.' });
    assert.equal(second.status, 200);
    assert.equal(second.data.review.id, first.data.review.id);
    const afterListing = (await client().get('/api/listings')).data.listings.find((l) => l.id === 'l2');
    assert.equal(afterListing.reviewsCount, mid.reviewsCount);
  });

  it('admin district/trip validation rejects corrupt data', async () => {
    const admin = await login('admin@karnataka.demo', 'Admin123', 'admin');
    assert.equal((await admin.put('/api/admin/districts/d1', { name: '', places: 'not-an-array' })).status, 400);
    assert.equal((await admin.post('/api/admin/trips', {
      title: 'Bad Trip Title', days: 1.5, price: -5, districts: 'Mysuru',
      description: 'A trip that should be rejected by validation.', published: 'false',
    })).status, 400);
    const trip = await admin.post('/api/admin/trips', {
      title: 'Regression Trip', days: 2, price: 3000, districts: ['Mysuru'],
      description: 'A valid regression trip for validation checks.', published: false,
    });
    assert.equal(trip.status, 201, JSON.stringify(trip.data));
    assert.equal((await admin.put(`/api/admin/trips/${trip.data.trip.id}`, { days: 0, price: -5 })).status, 400);
  });

  it('favourites and planner reject invalid input', async () => {
    const c = await registerTourist('fav@example.com');
    assert.equal((await c.post('/api/favourites', { kind: 'listings', itemId: 'no-such-listing' })).status, 404);
    assert.equal((await c.post('/api/favourites', { kind: 'listings', itemId: { x: 1 } })).status, 400);
    assert.equal((await c.post('/api/planner', { districts: ['Atlantis'], days: 3 })).status, 400);
    assert.equal((await c.post('/api/planner', { districts: ['Kodagu'], days: 9999 })).status, 400);
    const saved = await c.post('/api/planner', { title: 'My Regression Plan', districts: ['Kodagu'], days: 3, travellers: 2, budget: 10000 });
    assert.ok([200, 201].includes(saved.status));
    assert.equal(saved.data.planner.title, 'My Regression Plan');
  });

  it('public listings do not expose owner email', async () => {
    const listings = (await client().get('/api/listings')).data.listings;
    assert.ok(listings.length > 0);
    assert.ok(listings.every((l) => !l.owner));
  });
});
