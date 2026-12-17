import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildItinerary, calcBookingPrice, canAccess, canTransition, estimateTripBudget,
  extractGuideEntities, fetchDistrictWeather, filterDistricts, filterListings,
  googleDirectionsUrl, googleMapsUrl, guideReply, isValidAadhaar, isValidPan,
  isWeatherCacheFresh, listingCoords, makeBookingId, maskAadhaar, maskPan,
  nightsBetween, osmEmbedUrl, parseOpenMeteo, recommendListings, transitionBooking,
  validateBooking, weatherCodeLabel, weatherTip,
} from '../src/logic.js';
import {
  authenticateHashed, createSession, createUserRecord, hashPassword, isLockedOut,
  isSessionExpired, lockoutRemainingSeconds, passwordPolicy, publicUser,
  recordFailedAttempt, validateRegistration, verifyPassword,
} from '../src/auth.js';
import { DEMO_CREDENTIALS, DEMO_USERS, SEED_DISTRICTS, SEED_LISTINGS } from '../src/data.js';

const homestay = { type: 'homestay', price: 2000, capacity: 6 };
const guide = { type: 'guide', price: 1500, capacity: 10 };
const cultural = { type: 'cultural', price: 500, capacity: 20 };

describe('booking price calculation', () => {
  it('homestay: nights × rooms × rate plus 12% tax', () => {
    const p = calcBookingPrice(homestay, { checkIn: '2027-01-10', checkOut: '2027-01-13', rooms: 2 });
    assert.equal(p.nights, 3);
    assert.equal(p.subtotal, 12000);
    assert.equal(p.tax, 1440);
    assert.equal(p.total, 13440);
  });
  it('guide: flat per-day price regardless of group size', () => {
    const p = calcBookingPrice(guide, { groupSize: 8 });
    assert.equal(p.subtotal, 1500);
    assert.equal(p.total, 1680);
  });
  it('cultural: price per person', () => {
    const p = calcBookingPrice(cultural, { persons: 4 });
    assert.equal(p.subtotal, 2000);
    assert.equal(p.total, 2240);
  });
  it('nightsBetween counts whole nights', () => {
    assert.equal(nightsBetween('2027-02-01', '2027-02-01'), 0);
    assert.equal(nightsBetween('2027-02-01', '2027-02-05'), 4);
  });
});

describe('booking validation', () => {
  const today = '2027-01-01';
  it('accepts a valid homestay booking', () => {
    assert.deepEqual(validateBooking(homestay, { checkIn: '2027-01-10', checkOut: '2027-01-12', guests: 2, rooms: 1 }, today), []);
  });
  it('rejects past dates and checkout before checkin', () => {
    const errs = validateBooking(homestay, { checkIn: '2026-12-20', checkOut: '2026-12-19', guests: 2, rooms: 1 }, today);
    assert.ok(errs.some((e) => e.includes('past')));
    assert.ok(errs.some((e) => e.includes('at least one night')));
  });
  it('rejects guests above capacity', () => {
    const errs = validateBooking(homestay, { checkIn: '2027-01-10', checkOut: '2027-01-11', guests: 99, rooms: 1 }, today);
    assert.ok(errs.some((e) => e.includes('at most 6 guests')));
  });
  it('guide booking needs date, group size and language', () => {
    assert.ok(validateBooking(guide, { date: '', groupSize: 0, language: '' }, today).length >= 3);
    assert.deepEqual(validateBooking(guide, { date: '2027-01-05', groupSize: 4, language: 'Kannada' }, today), []);
  });
  it('cultural booking validates persons', () => {
    assert.ok(validateBooking(cultural, { date: '2027-01-05', persons: 0 }, today).length >= 1);
    assert.deepEqual(validateBooking(cultural, { date: '2027-01-05', persons: 3 }, today), []);
  });
});

describe('search and filter', () => {
  it('seed data covers every district exactly once', () => {
    const names = SEED_DISTRICTS.map((d) => d.name);
    assert.equal(new Set(names).size, names.length);
    assert.ok(names.includes('Kodagu') && names.includes('Vijayanagara') && names.includes('Yadgir'));
  });
  it('filters districts by theme and region', () => {
    const beaches = filterDistricts(SEED_DISTRICTS, { theme: 'beach' });
    assert.ok(beaches.length >= 3 && beaches.every((d) => d.themes.includes('beach')));
    const coastal = filterDistricts(SEED_DISTRICTS, { region: 'Coastal' });
    assert.ok(coastal.every((d) => d.region === 'Coastal'));
  });
  it('searches districts by famous place', () => {
    const res = filterDistricts(SEED_DISTRICTS, { query: 'Hampi' });
    assert.ok(res.some((d) => d.name === 'Vijayanagara'));
  });
  it('filters listings by type and hides pending listings', () => {
    const homestays = filterListings(SEED_LISTINGS, { type: 'homestay' });
    assert.ok(homestays.length >= 3 && homestays.every((l) => l.type === 'homestay' && l.status === 'approved'));
    assert.ok(!filterListings(SEED_LISTINGS, {}).some((l) => l.status === 'pending'));
  });
  it('filters listings by max price and sorts', () => {
    const cheap = filterListings(SEED_LISTINGS, { maxPrice: 700, sort: 'price-low' });
    assert.ok(cheap.every((l) => l.price <= 700));
    assert.ok(cheap[0].price <= cheap[cheap.length - 1].price);
  });
});

describe('auth and role guards (hashed demo users)', () => {
  const hashedDemoUsers = async () => Promise.all(DEMO_CREDENTIALS.map(async ({ password, ...profile }) => ({
    ...profile, isDemo: true, credential: await hashPassword(password),
  })));

  it('logs in each demo role with correct credentials', async () => {
    const users = await hashedDemoUsers();
    assert.equal((await authenticateHashed(users, 'tourist@karnataka.demo', 'DemoUser123', 'user')).ok, true);
    assert.equal((await authenticateHashed(users, 'business@karnataka.demo', 'Business123', 'business')).ok, true);
    assert.equal((await authenticateHashed(users, 'admin@karnataka.demo', 'Admin123', 'admin')).ok, true);
  });
  it('rejects wrong password and wrong portal with the same generic error', async () => {
    const users = await hashedDemoUsers();
    const wrongPassword = await authenticateHashed(users, 'tourist@karnataka.demo', 'wrong', 'user');
    const wrongPortal = await authenticateHashed(users, 'admin@karnataka.demo', 'Admin123', 'user');
    const unknown = await authenticateHashed(users, 'nobody@example.com', 'Whatever123', 'user');
    assert.equal(wrongPassword.ok, false);
    assert.equal(wrongPassword.error, wrongPortal.error);
    assert.equal(wrongPassword.error, unknown.error);
  });
  it('never returns password or credential material in the public user', async () => {
    const users = await hashedDemoUsers();
    const res = await authenticateHashed(users, 'tourist@karnataka.demo', 'DemoUser123', 'user');
    assert.equal(res.user.password, undefined);
    assert.equal(res.user.credential, undefined);
    assert.equal(publicUser(users[0]).credential, undefined);
    assert.ok(DEMO_USERS.every((u) => u.password === undefined));
  });
  it('canAccess enforces role areas', () => {
    assert.equal(canAccess({ role: 'user' }, ['admin']), false);
    assert.equal(canAccess({ role: 'admin' }, ['admin']), true);
    assert.equal(canAccess(null, ['user']), false);
  });
});

describe('password security', () => {
  it('hashes with a random salt and verifies only the correct password', async () => {
    const a = await hashPassword('MyPass123');
    const b = await hashPassword('MyPass123');
    assert.notEqual(a.salt, b.salt);
    assert.notEqual(a.hash, b.hash);
    assert.equal(a.algo, 'PBKDF2-SHA256');
    assert.ok(a.iterations >= 100000);
    assert.equal(await verifyPassword('MyPass123', a), true);
    assert.equal(await verifyPassword('MyPass124', a), false);
    assert.ok(!JSON.stringify(a).includes('MyPass123'));
  });
  it('enforces the password policy and scores strength', () => {
    assert.equal(passwordPolicy('short1').ok, false);
    assert.equal(passwordPolicy('onlyletters').ok, false);
    assert.equal(passwordPolicy('12345678').ok, false);
    assert.equal(passwordPolicy('goodpass1').ok, true);
    assert.ok(passwordPolicy('GoodPass123!').score > passwordPolicy('goodpass1').score);
  });
  it('locks out after 5 failed attempts for 60 seconds', () => {
    let attempt;
    const now = 1_000_000;
    for (let i = 0; i < 5; i++) attempt = recordFailedAttempt(attempt, now);
    assert.equal(isLockedOut(attempt, now), true);
    assert.equal(lockoutRemainingSeconds(attempt, now), 60);
    assert.equal(isLockedOut(attempt, now + 61_000), false);
  });
  it('expires sessions (remember-me 7 days, otherwise short)', () => {
    const now = Date.UTC(2027, 0, 1);
    const remembered = createSession({ id: 'u1', role: 'user', email: 'a@b.in', name: 'A' }, true, now);
    const tabOnly = createSession({ id: 'u1', role: 'user', email: 'a@b.in', name: 'A' }, false, now);
    assert.equal(isSessionExpired(remembered, now + 6 * 24 * 3600 * 1000), false);
    assert.equal(isSessionExpired(remembered, now + 8 * 24 * 3600 * 1000), true);
    assert.equal(isSessionExpired(tabOnly, now + 9 * 3600 * 1000), true);
    assert.equal(isSessionExpired(null, now), true);
  });
  it('registers a new user hashed and rejects duplicate emails', async () => {
    const input = { role: 'user', name: 'Asha Rao', email: 'Asha@Example.in', password: 'AshaPass123', confirmPassword: 'AshaPass123' };
    const res = await createUserRecord(input, []);
    assert.equal(res.ok, true);
    assert.equal(res.user.email, 'asha@example.in');
    assert.equal(res.user.password, undefined);
    assert.equal(await verifyPassword('AshaPass123', res.user.credential), true);
    const duplicate = await createUserRecord(input, [res.user]);
    assert.equal(duplicate.ok, false);
    assert.match(duplicate.error, /already exists/i);
  });
  it('validates registration fields including business details', () => {
    assert.ok(validateRegistration({ role: 'business', name: 'A', email: 'bad', password: 'x', confirmPassword: 'y' }, []).length >= 4);
    assert.deepEqual(validateRegistration({
      role: 'business', name: 'Asha Rao', email: 'asha@example.in', password: 'AshaPass123',
      confirmPassword: 'AshaPass123', businessName: 'Asha Homestay', businessType: 'Homestay', district: 'Kodagu',
    }, []), []);
  });
});

describe('booking id and status transitions', () => {
  it('makes a formatted booking id', () => {
    assert.match(makeBookingId(new Date('2027-01-05T10:00:00'), 1234), /^KT-20270105-1234$/);
  });
  it('allows confirmed → completed/cancelled only', () => {
    assert.equal(canTransition('confirmed', 'completed'), true);
    assert.equal(canTransition('confirmed', 'cancelled'), true);
    assert.equal(canTransition('cancelled', 'confirmed'), false);
    assert.equal(canTransition('completed', 'cancelled'), false);
  });
  it('transitionBooking returns a new booking and throws on illegal moves', () => {
    const b = { id: 'KT-1', status: 'confirmed' };
    assert.equal(transitionBooking(b, 'completed').status, 'completed');
    assert.equal(b.status, 'confirmed');
    assert.throws(() => transitionBooking({ status: 'cancelled' }, 'confirmed'));
  });
});

describe('KYC demo validation and masking', () => {
  it('validates PAN and Aadhaar formats', () => {
    assert.equal(isValidPan('ABCDE1234F'), true);
    assert.equal(isValidPan('ABC123'), false);
    assert.equal(isValidAadhaar('1234 5678 9012'), true);
    assert.equal(isValidAadhaar('12345'), false);
  });
  it('masks IDs so full values are never stored', () => {
    assert.equal(maskPan('ABCDE1234F'), 'XXXXX1234X');
    assert.equal(maskAadhaar('123456789012'), 'XXXX XXXX 9012');
  });
});

describe('trip planner and guide agent', () => {
  it('estimates a trip budget with transport buffer', () => {
    const b = estimateTripBudget({ days: 3, travellers: 2, style: 'comfort' });
    assert.equal(b.stayFood, 2500 * 3 * 2);
    assert.equal(b.total, b.stayFood + b.transport);
  });
  it('guide agent suggests beach districts and booking help', () => {
    const beach = guideReply('best beach districts?', SEED_DISTRICTS, SEED_LISTINGS);
    assert.ok(beach.suggestions.length > 0);
    assert.match(guideReply('how do I book a homestay?', SEED_DISTRICTS, SEED_LISTINGS).text, /booking/i);
    assert.match(guideReply('safety tips', SEED_DISTRICTS, SEED_LISTINGS).text, /112/);
  });
});

import { createTranslator, translate } from '../src/i18n.js';

describe('Kannada / English translation', () => {
  it('returns Kannada in kn mode and English in en mode for a known key', () => {
    assert.equal(translate('kn', 'My Bookings'), 'ನನ್ನ ಬುಕಿಂಗ್‌ಗಳು');
    assert.equal(translate('en', 'My Bookings'), 'My Bookings');
    assert.equal(translate('kn', 'Districts'), 'ಜಿಲ್ಲೆಗಳು');
    assert.equal(translate('kn', 'Dark mode'), 'ಡಾರ್ಕ್ ಮೋಡ್');
  });
  it('falls back to the English text for a missing key', () => {
    assert.equal(translate('kn', 'Some untranslated string'), 'Some untranslated string');
    assert.equal(translate('en', 'Some untranslated string'), 'Some untranslated string');
  });
  it('createTranslator binds the language', () => {
    const tKn = createTranslator('kn');
    const tEn = createTranslator('en');
    assert.equal(tKn('Home'), 'ಮುಖಪುಟ');
    assert.equal(tEn('Home'), 'Home');
    assert.equal(tKn('Trip Planner'), 'ಪ್ರವಾಸ ಯೋಜಕ');
  });
  it('Guide Agent replies in Kannada when lang is kn', () => {
    const beach = guideReply('best beach districts?', SEED_DISTRICTS, SEED_LISTINGS, 'kn');
    assert.match(beach.text, /[ಀ-೿]/);
    assert.ok(beach.suggestions.length > 0);
    const safety = guideReply('ಸುರಕ್ಷತಾ ಸಲಹೆಗಳು', SEED_DISTRICTS, SEED_LISTINGS, 'kn');
    assert.match(safety.text, /112/);
    assert.match(safety.text, /[ಀ-೿]/);
  });
});

describe('maps', () => {
  it('every district and listing has coordinates', () => {
    assert.ok(SEED_DISTRICTS.every((d) => Number.isFinite(d.lat) && Number.isFinite(d.lng)));
    assert.ok(SEED_LISTINGS.every((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng)));
    const kodagu = SEED_DISTRICTS.find((d) => d.name === 'Kodagu');
    assert.ok(kodagu.lat > 12 && kodagu.lat < 13 && kodagu.lng > 75 && kodagu.lng < 76);
  });
  it('builds OpenStreetMap embed and Google Maps links', () => {
    const embed = osmEmbedUrl(12.4244, 75.7382);
    assert.match(embed, /openstreetmap\.org\/export\/embed\.html/);
    assert.match(embed, /marker=12\.4244,75\.7382/);
    assert.equal(osmEmbedUrl('x', null), '');
    assert.match(googleMapsUrl('Kodagu, Karnataka'), /google\.com\/maps\/search/);
    assert.match(googleDirectionsUrl('Kodagu, Karnataka'), /google\.com\/maps\/dir/);
  });
  it('falls back to district coordinates for a listing without its own', () => {
    const coords = listingCoords({ district: 'Mysuru' }, SEED_DISTRICTS);
    const mysuru = SEED_DISTRICTS.find((d) => d.name === 'Mysuru');
    assert.deepEqual(coords, { lat: mysuru.lat, lng: mysuru.lng });
  });
});

describe('live weather helpers', () => {
  it('maps WMO codes to English and Kannada labels', () => {
    assert.equal(weatherCodeLabel(0, 'en'), 'Clear sky');
    assert.equal(weatherCodeLabel(61, 'en'), 'Light rain');
    assert.match(weatherCodeLabel(61, 'kn'), /[ಀ-೿]/);
    assert.equal(weatherCodeLabel(999, 'en'), 'Weather unavailable');
  });
  it('gives practical weather tips', () => {
    assert.match(weatherTip({ weatherCode: 95 }), /Thunderstorm/);
    assert.match(weatherTip({ weatherCode: 63 }), /raincoat/i);
    assert.match(weatherTip({ weatherCode: 0, temperature: 36 }), /hot/i);
    assert.match(weatherTip({ weatherCode: 61 }, 'kn'), /[ಀ-೿]/);
  });
  it('cache is fresh for 30 minutes only', () => {
    const entry = { fetchedAt: 1_000_000, data: { current: {} } };
    assert.equal(isWeatherCacheFresh(entry, 1_000_000 + 29 * 60 * 1000), true);
    assert.equal(isWeatherCacheFresh(entry, 1_000_000 + 31 * 60 * 1000), false);
    assert.equal(isWeatherCacheFresh(null), false);
  });
  it('parses Open-Meteo responses and uses the cache', async () => {
    const payload = {
      current: { temperature_2m: 24.5, apparent_temperature: 25.1, relative_humidity_2m: 70, wind_speed_10m: 9, weather_code: 2, time: '2027-01-01T10:00' },
      daily: {
        time: ['2027-01-01', '2027-01-02', '2027-01-03'], weather_code: [2, 61, 0],
        temperature_2m_max: [28, 26, 29], temperature_2m_min: [17, 16, 18],
        precipitation_probability_max: [10, 80, 0],
      },
    };
    const parsed = parseOpenMeteo(payload);
    assert.equal(parsed.current.temperature, 24.5);
    assert.equal(parsed.daily.length, 3);
    assert.equal(parsed.daily[1].rainChance, 80);

    let calls = 0;
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    const fetchImpl = async () => { calls++; return { ok: true, json: async () => payload }; };
    const place = { id: 'd-kodagu', name: 'Kodagu', lat: 12.4244, lng: 75.7382 };
    const first = await fetchDistrictWeather(place, { fetchImpl, storage, now: 5_000_000 });
    const second = await fetchDistrictWeather(place, { fetchImpl, storage, now: 5_000_000 + 10 * 60 * 1000 });
    assert.equal(calls, 1);
    assert.equal(first.fromCache, false);
    assert.equal(second.fromCache, true);
    await assert.rejects(() => fetchDistrictWeather({ name: 'Nowhere' }, { fetchImpl, storage }));
  });
});

describe('smarter Guide Agent', () => {
  it('extracts theme, days, budget and travellers from English', () => {
    const e = extractGuideEntities('3 day beach trip under ₹12000 for 2 people', SEED_DISTRICTS);
    assert.equal(e.theme, 'beach');
    assert.equal(e.days, 3);
    assert.equal(e.budget, 12000);
    assert.equal(e.travellers, 2);
    assert.equal(e.intent, 'itinerary');
  });
  it('extracts district aliases and Kannada keywords', () => {
    assert.equal(extractGuideEntities('weather in Coorg', SEED_DISTRICTS).district, 'Kodagu');
    assert.equal(extractGuideEntities('weather in Coorg', SEED_DISTRICTS).intent, 'weather');
    const kn = extractGuideEntities('ಕೊಡಗಿನಲ್ಲಿ ಹವಾಮಾನ ಹೇಗಿದೆ?', SEED_DISTRICTS);
    assert.equal(kn.district, 'Kodagu');
    assert.equal(kn.intent, 'weather');
    assert.equal(extractGuideEntities('₹2000 ಒಳಗಿನ ಹೋಮ್‌ಸ್ಟೇಗಳು', SEED_DISTRICTS).type, 'homestay');
    assert.equal(extractGuideEntities('₹2000 ಒಳಗಿನ ಹೋಮ್‌ಸ್ಟೇಗಳು', SEED_DISTRICTS).budget, 2000);
  });
  it('ranks listings by budget and type', () => {
    const recs = recommendListings(SEED_LISTINGS, SEED_DISTRICTS, { type: 'homestay', budget: 2000, intent: 'recommend' }, 3);
    assert.ok(recs.length >= 1);
    assert.ok(recs.every(({ listing }) => listing.type === 'homestay' && listing.price <= 2000 && listing.status === 'approved'));
  });
  it('builds a day-wise itinerary with the requested number of days', () => {
    const itinerary = buildItinerary(SEED_DISTRICTS, SEED_LISTINGS, { district: 'Kodagu', days: 3, budget: 10000 });
    assert.equal(itinerary.days.length, 3);
    assert.deepEqual(itinerary.districtNames, ['Kodagu']);
    assert.ok(itinerary.totalEstimate > 0);
    assert.ok(itinerary.days.every((d) => d.places.length > 0));
  });
  it('replies with actions, context follow-ups and a clarifying fallback', () => {
    const plan = guideReply('plan 3 days in Kodagu under 10000', SEED_DISTRICTS, SEED_LISTINGS);
    assert.equal(plan.intent, 'itinerary');
    assert.ok(plan.actions.some((a) => a.type === 'planner'));
    assert.equal(plan.context.district, 'Kodagu');

    const weather = guideReply('weather there?', SEED_DISTRICTS, SEED_LISTINGS, 'en', plan.context);
    assert.equal(weather.intent, 'weather');
    assert.equal(weather.weatherDistrict, 'Kodagu');

    const guide = guideReply('book a guide there', SEED_DISTRICTS, SEED_LISTINGS, 'en', plan.context);
    assert.ok(guide.actions.some((a) => a.type === 'listing'));

    const cheaper = guideReply('cheaper?', SEED_DISTRICTS, SEED_LISTINGS, 'en', { budget: 3000, type: 'homestay' });
    assert.ok(cheaper.context.budget < 3000);

    const fallback = guideReply('something nice please', SEED_DISTRICTS, SEED_LISTINGS);
    assert.match(fallback.text, /theme|budget/i);
  });
  it('Kannada chips get Kannada replies with working actions', () => {
    const res = guideReply('₹2000 ಒಳಗಿನ ಹೋಮ್‌ಸ್ಟೇಗಳು', SEED_DISTRICTS, SEED_LISTINGS, 'kn');
    assert.match(res.text, /[ಀ-೿]/);
    assert.ok(res.actions.some((a) => a.type === 'listing'));
    const plan = guideReply('₹10000 ಒಳಗೆ 3 ದಿನ ಕೊಡಗು ಪ್ರವಾಸ', SEED_DISTRICTS, SEED_LISTINGS, 'kn');
    assert.equal(plan.intent, 'itinerary');
    assert.equal(plan.itinerary.days.length, 3);
    assert.match(plan.text, /[ಀ-೿]/);
  });
});
