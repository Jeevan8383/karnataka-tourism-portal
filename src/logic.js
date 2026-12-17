// Pure business logic — no JSX, no DOM — so it can be unit-tested with node:test.

export const TAX_RATE = 0.12; // 12% GST/fees shown transparently in the price breakup

export const inr = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
export const slugify = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const dayMs = 24 * 60 * 60 * 1000;
export function parseDate(str) {
  if (!str || typeof str !== 'string') return null;
  const d = new Date(str + 'T00:00:00');
  return Number.isNaN(d.getTime()) ? null : d;
}
export function nightsBetween(checkIn, checkOut) {
  const a = parseDate(checkIn), b = parseDate(checkOut);
  if (!a || !b) return 0;
  return Math.round((b - a) / dayMs);
}
export function todayISO(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/**
 * Price calculation for every bookable type.
 * homestay: price/night × nights × rooms
 * guide:    price/day for the group (flat)
 * cultural / trip: price/person × persons
 */
export function calcBookingPrice(listing, details = {}) {
  const price = Number(listing?.price) || 0;
  let quantity = 1, unitLabel = 'booking', nights = 0;
  if (listing?.type === 'homestay') {
    nights = Math.max(0, nightsBetween(details.checkIn, details.checkOut));
    const rooms = Math.max(1, Number(details.rooms) || 1);
    quantity = nights * rooms;
    unitLabel = `${nights} night(s) × ${rooms} room(s)`;
  } else if (listing?.type === 'guide') {
    quantity = 1;
    unitLabel = 'per day (group)';
  } else {
    const persons = Math.max(1, Number(details.persons) || 1);
    quantity = persons;
    unitLabel = `${persons} person(s)`;
  }
  const subtotal = price * quantity;
  const tax = Math.round(subtotal * TAX_RATE);
  return { price, quantity, nights, unitLabel, subtotal, tax, total: subtotal + tax };
}

/** Returns an array of human-readable validation errors (empty = valid). */
export function validateBooking(listing, details = {}, today = todayISO()) {
  const errors = [];
  if (!listing) return ['Listing not found.'];
  const capacity = Number(listing.capacity) || 20;
  const maxDate = (() => { const d = parseDate(today) || new Date(); d.setFullYear(d.getFullYear() + 2); return d.toISOString().slice(0, 10); })();
  const checkNotPast = (value, label) => {
    if (!value || typeof value !== 'string') { errors.push(`${label} is required.`); return; }
    if (!parseDate(value)) { errors.push(`${label} is not a valid date.`); return; }
    if (value < today) errors.push(`${label} cannot be in the past.`);
    if (value > maxDate) errors.push(`${label} cannot be more than 2 years in advance.`);
  };
  if (listing.type === 'homestay') {
    checkNotPast(details.checkIn, 'Check-in date');
    checkNotPast(details.checkOut, 'Check-out date');
    if (details.checkIn && details.checkOut && nightsBetween(details.checkIn, details.checkOut) < 1)
      errors.push('Check-out must be at least one night after check-in.');
    if (details.checkIn && details.checkOut && nightsBetween(details.checkIn, details.checkOut) > 30)
      errors.push('Homestay bookings are limited to 30 nights.');
    const guests = Number(details.guests), rooms = Number(details.rooms);
    if (!Number.isInteger(guests) || guests < 1) errors.push('Guests must be at least 1.');
    if (guests > capacity) errors.push(`This homestay allows at most ${capacity} guests.`);
    if (!Number.isInteger(rooms) || rooms < 1 || rooms > 10) errors.push('Rooms must be between 1 and 10.');
  } else if (listing.type === 'guide') {
    checkNotPast(details.date, 'Tour date');
    const group = Number(details.groupSize);
    if (!Number.isInteger(group) || group < 1) errors.push('Group size must be at least 1.');
    if (group > capacity) errors.push(`This guide takes at most ${capacity} people per group.`);
    if (!details.language || typeof details.language !== 'string') errors.push('Please choose a preferred language.');
  } else {
    checkNotPast(details.date, 'Date');
    const persons = Number(details.persons);
    if (!Number.isInteger(persons) || persons < 1) errors.push('Persons must be at least 1.');
    if (persons > capacity) errors.push(`This experience allows at most ${capacity} persons.`);
  }
  return errors;
}

export function filterDistricts(districts, { query = '', region = 'All', theme = 'All', season = 'All', sort = 'name' } = {}) {
  const q = query.trim().toLowerCase();
  const out = districts.filter((d) => {
    const hay = `${d.name} ${d.region} ${d.description} ${d.places.join(' ')} ${d.themes.join(' ')}`.toLowerCase();
    return (!q || hay.includes(q))
      && (region === 'All' || d.region === region)
      && (theme === 'All' || d.themes.includes(theme))
      && (season === 'All' || d.bestSeason.toLowerCase().includes(season.toLowerCase()));
  });
  if (sort === 'name') out.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === 'region') out.sort((a, b) => a.region.localeCompare(b.region) || a.name.localeCompare(b.name));
  return out;
}

export function filterListings(listings, { query = '', type = 'All', district = 'All', maxPrice = Infinity, sort = 'rating' } = {}) {
  const q = query.trim().toLowerCase();
  const out = listings.filter((l) => {
    const hay = `${l.name} ${l.district} ${l.type} ${l.description}`.toLowerCase();
    return l.status === 'approved'
      && (!q || hay.includes(q))
      && (type === 'All' || l.type === type)
      && (district === 'All' || l.district === district)
      && l.price <= maxPrice;
  });
  if (sort === 'rating') out.sort((a, b) => b.rating - a.rating);
  if (sort === 'price-low') out.sort((a, b) => a.price - b.price);
  if (sort === 'price-high') out.sort((a, b) => b.price - a.price);
  if (sort === 'name') out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/** Role guard: which roles may open a route area. */
export function canAccess(session, allowedRoles) {
  if (!session) return false;
  return allowedRoles.includes(session.role);
}

let bookingSeq = 1000;
export function makeBookingId(now = new Date(), seq = ++bookingSeq) {
  const p = (n) => String(n).padStart(2, '0');
  return `KT-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${seq}`;
}

const TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};
export function canTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}
export function transitionBooking(booking, to) {
  if (!canTransition(booking.status, to))
    throw new Error(`Cannot change a ${booking.status} booking to ${to}.`);
  return { ...booking, status: to };
}

// --- KYC demo format validation (never store full IDs; only masked forms) ---
export const isValidPan = (pan) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(pan || '').trim().toUpperCase());
export const isValidAadhaar = (a) => /^[0-9]{12}$/.test(String(a || '').replace(/[\s-]/g, ''));
export const maskPan = (pan) => { const p = String(pan || '').trim().toUpperCase(); return p.length === 10 ? `XXXXX${p.slice(5, 9)}X` : 'XXXXXXXXXX'; };
export const maskAadhaar = (a) => { const d = String(a || '').replace(/[\s-]/g, ''); return d.length === 12 ? `XXXX XXXX ${d.slice(8)}` : 'XXXX XXXX XXXX'; };

/** Rough trip budget: per-person per-day base by travel style + transport buffer. */
export function estimateTripBudget({ days = 1, travellers = 1, style = 'comfort' } = {}) {
  const perDay = { budget: 1200, comfort: 2500, premium: 5000 }[style] ?? 2500;
  const d = Math.max(1, Number(days) || 1), t = Math.max(1, Number(travellers) || 1);
  const stayFood = perDay * d * t;
  const transport = Math.round(stayFood * 0.25);
  return { perDay, days: d, travellers: t, stayFood, transport, total: stayFood + transport };
}

// --- Maps helpers (OpenStreetMap embed, no API key needed) ---
export function osmEmbedUrl(lat, lng, span = 0.18) {
  const la = Number(lat), ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return '';
  const bbox = [ln - span, la - span / 1.6, ln + span, la + span / 1.6].map((n) => n.toFixed(5)).join(',');
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${la},${ln}`;
}
export const googleMapsUrl = (query) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
export const googleDirectionsUrl = (query) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
export function listingCoords(listing, districts = []) {
  if (Number.isFinite(Number(listing?.lat)) && Number.isFinite(Number(listing?.lng)) && listing.lat != null)
    return { lat: Number(listing.lat), lng: Number(listing.lng) };
  const d = districts.find((x) => x.name === listing?.district);
  return d && d.lat != null ? { lat: d.lat, lng: d.lng } : null;
}

// --- Live weather (Open-Meteo, free, no API key) ---
export const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000;
const WMO = {
  0: ['Clear sky', 'ಸ್ಪಷ್ಟ ಆಕಾಶ'], 1: ['Mainly clear', 'ಹೆಚ್ಚಾಗಿ ಸ್ಪಷ್ಟ'], 2: ['Partly cloudy', 'ಭಾಗಶಃ ಮೋಡ'],
  3: ['Overcast', 'ಮೋಡ ಕವಿದಿದೆ'], 45: ['Fog', 'ಮಂಜು'], 48: ['Fog', 'ಮಂಜು'],
  51: ['Light drizzle', 'ಸಣ್ಣ ತುಂತುರು ಮಳೆ'], 53: ['Drizzle', 'ತುಂತುರು ಮಳೆ'], 55: ['Dense drizzle', 'ದಟ್ಟ ತುಂತುರು ಮಳೆ'],
  61: ['Light rain', 'ಸಣ್ಣ ಮಳೆ'], 63: ['Rain', 'ಮಳೆ'], 65: ['Heavy rain', 'ಭಾರೀ ಮಳೆ'],
  66: ['Freezing rain', 'ಘನೀಕರಿಸುವ ಮಳೆ'], 67: ['Freezing rain', 'ಘನೀಕರಿಸುವ ಮಳೆ'],
  71: ['Light snow', 'ಸಣ್ಣ ಹಿಮ'], 73: ['Snow', 'ಹಿಮ'], 75: ['Heavy snow', 'ಭಾರೀ ಹಿಮ'], 77: ['Snow grains', 'ಹಿಮ ಕಣಗಳು'],
  80: ['Light showers', 'ಸಣ್ಣ ಮಳೆ ಸುರಿತ'], 81: ['Rain showers', 'ಮಳೆ ಸುರಿತ'], 82: ['Violent rain showers', 'ತೀವ್ರ ಮಳೆ ಸುರಿತ'],
  85: ['Snow showers', 'ಹಿಮ ಸುರಿತ'], 86: ['Snow showers', 'ಹಿಮ ಸುರಿತ'],
  95: ['Thunderstorm', 'ಗುಡುಗು ಸಹಿತ ಮಳೆ'], 96: ['Thunderstorm with hail', 'ಆಲಿಕಲ್ಲು ಸಹಿತ ಗುಡುಗು ಮಳೆ'],
  99: ['Thunderstorm with hail', 'ಆಲಿಕಲ್ಲು ಸಹಿತ ಗುಡುಗು ಮಳೆ'],
};
export function weatherCodeLabel(code, lang = 'en') {
  const entry = WMO[Number(code)];
  if (!entry) return lang === 'kn' ? 'ಹವಾಮಾನ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ' : 'Weather unavailable';
  return lang === 'kn' ? entry[1] : entry[0];
}
export function weatherTip({ weatherCode, temperature, rainChance, windSpeed } = {}, lang = 'en') {
  const code = Number(weatherCode);
  const rainy = [51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99].includes(code) || Number(rainChance) >= 50;
  const kn = lang === 'kn';
  if ([95, 96, 99].includes(code)) return kn ? 'ಗುಡುಗು ಮಳೆ ಸಾಧ್ಯ: ಒಳಾಂಗಣದಲ್ಲಿ ಇರಿ, ನೀರಿನಿಂದ ದೂರವಿರಿ ಮತ್ತು ಪ್ರಯಾಣವನ್ನು ಮುಂದೂಡಿ.' : 'Thunderstorms possible: stay indoors, avoid water bodies and postpone exposed travel.';
  if (rainy) return kn ? 'ಮಳೆ ಸಾಧ್ಯ: ಮಳೆಕೋಟು ಮತ್ತು ಜಲನಿರೋಧಕ ಪಾದರಕ್ಷೆ ತೆಗೆದುಕೊಂಡು ಹೋಗಿ; ಜಲಪಾತಗಳು ಸುಂದರವಾಗಿರುತ್ತವೆ ಆದರೆ ಬಂಡೆಗಳು ಜಾರುತ್ತವೆ.' : 'Rain is likely: carry a raincoat and grippy footwear; waterfalls look great but rocks are slippery.';
  if (Number(temperature) >= 34) return kn ? 'ಬಿಸಿಲು ಹೆಚ್ಚು: ಬೇಗ ಪ್ರಾರಂಭಿಸಿ, ನೀರು ಕುಡಿಯಿರಿ ಮತ್ತು ಮಧ್ಯಾಹ್ನ ನೆರಳಿನಲ್ಲಿ ವಿಶ್ರಾಂತಿ ಪಡೆಯಿರಿ.' : 'It is hot: start early, hydrate often and rest in the shade at midday.';
  if (Number(windSpeed) >= 35) return kn ? 'ಗಾಳಿ ಬಲವಾಗಿದೆ: ದೋಣಿ ಮತ್ತು ಬೆಟ್ಟದ ಅಂಚುಗಳಲ್ಲಿ ಎಚ್ಚರಿಕೆ ವಹಿಸಿ.' : 'Strong winds: take care on boats, viewpoints and hill edges.';
  if ([45, 48].includes(code)) return kn ? 'ಮಂಜು ಇದೆ: ನಿಧಾನವಾಗಿ ಚಾಲನೆ ಮಾಡಿ ಮತ್ತು ಸೂರ್ಯೋದಯದ ದೃಶ್ಯಕ್ಕಾಗಿ ಹೆಚ್ಚು ಸಮಯ ಇರಿಸಿ.' : 'Foggy conditions: drive slowly and allow extra time for sunrise viewpoints.';
  return kn ? 'ಹವಾಮಾನ ಪ್ರವಾಸಕ್ಕೆ ಅನುಕೂಲಕರವಾಗಿದೆ: ನೀರು ಮತ್ತು ಸೂರ್ಯ ರಕ್ಷಣೆ ತೆಗೆದುಕೊಂಡು ಹೋಗಿ.' : 'Pleasant travel weather: carry water and sun protection and enjoy.';
}
export function isWeatherCacheFresh(entry, now = Date.now(), ttlMs = WEATHER_CACHE_TTL_MS) {
  return Boolean(entry?.fetchedAt && entry?.data && now - entry.fetchedAt < ttlMs);
}
export function parseOpenMeteo(json) {
  const c = json?.current || {};
  const d = json?.daily || {};
  return {
    current: {
      temperature: c.temperature_2m, feelsLike: c.apparent_temperature,
      humidity: c.relative_humidity_2m, windSpeed: c.wind_speed_10m, weatherCode: c.weather_code,
      time: c.time,
    },
    daily: (d.time || []).map((date, i) => ({
      date, weatherCode: d.weather_code?.[i], max: d.temperature_2m_max?.[i],
      min: d.temperature_2m_min?.[i], rainChance: d.precipitation_probability_max?.[i],
    })),
  };
}
export function openMeteoUrl(lat, lng) {
  const params = new URLSearchParams({
    latitude: String(lat), longitude: String(lng),
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'Asia/Kolkata', forecast_days: '3',
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}
/**
 * Fetch live weather for a district/listing, with a 30-minute cache.
 * storage is injectable (localStorage in the browser, a fake in tests).
 */
export async function fetchDistrictWeather(place, { fetchImpl = globalThis.fetch, storage = null, now = Date.now(), force = false } = {}) {
  const lat = Number(place?.lat), lng = Number(place?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('No coordinates for this place.');
  const key = `weather:${place.id || place.name || `${lat},${lng}`}`;
  if (storage && !force) {
    try {
      const cached = JSON.parse(storage.getItem(key) || 'null');
      if (isWeatherCacheFresh(cached, now)) return { data: cached.data, fromCache: true, fetchedAt: cached.fetchedAt };
    } catch { /* ignore broken cache */ }
  }
  const res = await fetchImpl(openMeteoUrl(lat, lng));
  if (!res?.ok) throw new Error(`Weather service returned ${res?.status || 'an error'}.`);
  const data = parseOpenMeteo(await res.json());
  if (storage) {
    try { storage.setItem(key, JSON.stringify({ fetchedAt: now, data })); } catch { /* cache is optional */ }
  }
  return { data, fromCache: false, fetchedAt: now };
}

// --- Smarter Guide Agent: intent + entity extraction (English + Kannada) ---
const THEME_KEYWORDS = {
  beach: ['beach', 'coastal', 'coast', 'sea', 'island', 'ಕಡಲತೀರ', 'ಕರಾವಳಿ', 'ಸಮುದ್ರ', 'ದ್ವೀಪ'],
  hills: ['hill', 'hills', 'coffee', 'waterfall', 'falls', 'malnad', 'peak', 'trek', 'ಬೆಟ್ಟ', 'ಕಾಫಿ', 'ಜಲಪಾತ', 'ಮಲೆನಾಡು', 'ಚಾರಣ'],
  heritage: ['heritage', 'history', 'temple', 'hampi', 'palace', 'fort', 'ruins', 'ಪರಂಪರೆ', 'ಇತಿಹಾಸ', 'ದೇವಾಲಯ', 'ಹಂಪಿ', 'ಅರಮನೆ', 'ಕೋಟೆ'],
  wildlife: ['wildlife', 'forest', 'safari', 'tiger', 'elephant', 'bird', 'ವನ್ಯಜೀವಿ', 'ಅರಣ್ಯ', 'ಸಫಾರಿ', 'ಹುಲಿ', 'ಆನೆ'],
  food: ['food', 'eat', 'cuisine', 'tiffin', 'dose', 'dosa', 'seafood', 'ಆಹಾರ', 'ತಿನ್ನು', 'ಊಟ', 'ದೋಸೆ'],
  spiritual: ['spiritual', 'pilgrim', 'matha', 'dargah', 'ಆಧ್ಯಾತ್ಮಿಕ', 'ಯಾತ್ರೆ', 'ಮಠ'],
  adventure: ['adventure', 'climb', 'rafting', 'cave', 'ಸಾಹಸ', 'ಗುಹೆ'],
};
const DISTRICT_ALIASES = {
  coorg: 'Kodagu', madikeri: 'Kodagu', 'ಕೊಡಗು': 'Kodagu', 'ಮಡಿಕೇರಿ': 'Kodagu',
  hampi: 'Vijayanagara', hospet: 'Vijayanagara', 'ಹಂಪಿ': 'Vijayanagara',
  mangalore: 'Dakshina Kannada', mangaluru: 'Dakshina Kannada', 'ಮಂಗಳೂರು': 'Dakshina Kannada',
  bangalore: 'Bengaluru Urban', bengaluru: 'Bengaluru Urban', 'ಬೆಂಗಳೂರು': 'Bengaluru Urban',
  mysore: 'Mysuru', 'ಮೈಸೂರು': 'Mysuru', gokarna: 'Uttara Kannada', 'ಗೋಕರ್ಣ': 'Uttara Kannada',
  belur: 'Hassan', halebidu: 'Hassan', 'ಹಾಸನ': 'Hassan', badami: 'Bagalkote', 'ಬಾಗಲಕೋಟೆ': 'Bagalkote',
  bandipur: 'Chamarajanagar', 'ಚಾಮರಾಜನಗರ': 'Chamarajanagar', 'jog falls': 'Shivamogga', shimoga: 'Shivamogga', 'ಶಿವಮೊಗ್ಗ': 'Shivamogga',
  chickmagalur: 'Chikkamagaluru', chikmagalur: 'Chikkamagaluru', 'ಚಿಕ್ಕಮಗಳೂರು': 'Chikkamagaluru',
  hubli: 'Dharwad', hubballi: 'Dharwad', 'ಧಾರವಾಡ': 'Dharwad', gulbarga: 'Kalaburagi', 'ಕಲಬುರಗಿ': 'Kalaburagi',
  bijapur: 'Vijayapura', 'ವಿಜಯಪುರ': 'Vijayapura', bellary: 'Ballari', 'ಬಳ್ಳಾರಿ': 'Ballari',
  'ಉಡುಪಿ': 'Udupi', 'ಬೆಳಗಾವಿ': 'Belagavi', 'ಬೀದರ್': 'Bidar', 'ತುಮಕೂರು': 'Tumakuru', 'ಮಂಡ್ಯ': 'Mandya',
  'ಕೋಲಾರ': 'Kolar', 'ರಾಮನಗರ': 'Ramanagara', 'ಚಿತ್ರದುರ್ಗ': 'Chitradurga', 'ದಾವಣಗೆರೆ': 'Davanagere',
  'ಹಾವೇರಿ': 'Haveri', 'ಗದಗ': 'Gadag', 'ಕೊಪ್ಪಳ': 'Koppal', 'ರಾಯಚೂರು': 'Raichur', 'ಯಾದಗಿರಿ': 'Yadgir',
  'ಚಿಕ್ಕಬಳ್ಳಾಪುರ': 'Chikkaballapura',
  // Kannada locative stems (ಕೊಡಗಿನಲ್ಲಿ = "in Kodagu", etc.)
  'ಕೊಡಗಿ': 'Kodagu', 'ಮೈಸೂರಿ': 'Mysuru', 'ಬೆಂಗಳೂರಿ': 'Bengaluru Urban',
  'ಚಿಕ್ಕಮಗಳೂರಿ': 'Chikkamagaluru', 'ಮಂಗಳೂರಿ': 'Dakshina Kannada', 'ಧಾರವಾಡದಲ್ಲಿ': 'Dharwad',
};
const MONTHS = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  'ಜನವರಿ': 1, 'ಫೆಬ್ರವರಿ': 2, 'ಮಾರ್ಚ್': 3, 'ಏಪ್ರಿಲ್': 4, 'ಮೇ': 5, 'ಜೂನ್': 6, 'ಜುಲೈ': 7, 'ಆಗಸ್ಟ್': 8, 'ಸೆಪ್ಟೆಂಬರ್': 9, 'ಅಕ್ಟೋಬರ್': 10, 'ನವೆಂಬರ್': 11, 'ಡಿಸೆಂಬರ್': 12,
};
const DAY_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, 'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5 };

export function extractGuideEntities(input, districts = []) {
  const raw = String(input || '');
  const text = raw.toLowerCase();
  const has = (...words) => words.some((w) => text.includes(w) || raw.includes(w));

  let district = districts.find((d) => text.includes(d.name.toLowerCase()))?.name || null;
  if (!district) {
    for (const [alias, name] of Object.entries(DISTRICT_ALIASES)) {
      if (text.includes(alias) || raw.includes(alias)) { district = name; break; }
    }
  }
  const theme = Object.entries(THEME_KEYWORDS).find(([, words]) => has(...words))?.[0] || null;

  let days = null;
  const dayMatch = text.match(/(\d+)\s*(?:day|days|night|nights)/) || raw.match(/(\d+)\s*ದಿನ/);
  if (dayMatch) days = Number(dayMatch[1]);
  else {
    for (const [word, n] of Object.entries(DAY_WORDS)) {
      if ((text.includes(`${word} day`) || raw.includes(`${word} ದಿನ`))) { days = n; break; }
    }
  }

  let budget = null;
  const moneyCue = /(₹|rs\.?|inr|budget|under|below|within|cheap|price|cost|ಬಜೆಟ್|ಒಳಗೆ|ಅಗ್ಗ)/i.test(raw);
  if (moneyCue) {
    // Scan every number; skip day/people counts, prefer ₹/under/budget-adjacent
    // or large amounts (so "3 day trip under ₹12000" reads budget 12000, not 3).
    let bestScore = -1;
    for (const m of raw.matchAll(/([\d,]+(?:\.\d+)?)\s*(k|thousand|ಸಾವಿರ)?/gi)) {
      const after = raw.slice(m.index + m[0].length, m.index + m[0].length + 14).toLowerCase();
      if (/^\s*(day|days|night|nights|people|persons|travellers|travelers|guests|ದಿನ|ಜನ)/.test(after)) continue;
      let value = Number(m[1].replace(/,/g, ''));
      if (m[2]) value *= 1000;
      if (value < 100) continue;
      const before = raw.slice(Math.max(0, m.index - 16), m.index).toLowerCase();
      let score = value >= 1000 ? 2 : 0;
      if (/(₹|rs\.?|inr|budget|under|below|within|ಬಜೆಟ್|ಒಳಗೆ)\s*$/.test(before.trimEnd() + ' ') || /(₹|under|below|within|budget)/.test(before)) score += 3;
      if (m[2]) score += 2;
      if (score > bestScore || (score === bestScore && value > (budget || 0))) { bestScore = score; budget = value; }
    }
  }

  const peopleMatch = text.match(/(\d+)\s*(?:people|persons|travellers|travelers|guests|members)/) || raw.match(/(\d+)\s*ಜನ/);
  const travellers = peopleMatch ? Number(peopleMatch[1]) : null;
  const monthName = Object.keys(MONTHS).find((m) => text.includes(m) || raw.includes(m));
  const month = monthName ? MONTHS[monthName] : null;
  const season = has('monsoon', 'ಮಳೆಗಾಲ') ? 'monsoon' : has('winter', 'ಚಳಿಗಾಲ') ? 'winter' : has('summer', 'ಬೇಸಿಗೆ') ? 'summer' : null;

  const type = has('homestay', 'stay', 'hotel', 'room', 'ಹೋಮ್‌ಸ್ಟೇ', 'ವಸತಿ') ? 'homestay'
    : has('guide', 'ಮಾರ್ಗದರ್ಶಕ') && !has('guide agent', 'ಮಾರ್ಗದರ್ಶಿ ಏಜೆಂಟ್') ? 'guide'
    : has('cultural', 'craft', 'workshop', 'experience', 'ಸಾಂಸ್ಕೃತಿಕ', 'ಕರಕುಶಲ') ? 'cultural' : null;

  let intent = 'general';
  if (has('weather', 'rain', 'temperature', 'ಹವಾಮಾನ', 'ಮಳೆ', 'ತಾಪಮಾನ')) intent = 'weather';
  else if (has('safe', 'emergency', 'safety', 'ಸುರಕ್ಷತ', 'ತುರ್ತು')) intent = 'safety';
  else if (has('itinerary', 'plan', 'trip', 'ಯೋಜನೆ', 'ಪ್ರವಾಸ') && (days || district || theme || budget)) intent = 'itinerary';
  else if (has('cheaper', 'cheap', 'less price', 'ಅಗ್ಗ')) intent = 'cheaper';
  else if (has('book', 'booking', 'reserve', 'ಬುಕ್')) intent = 'booking';
  else if (theme || district || budget || type) intent = 'recommend';
  else if (/^(hi|hello|hey|namaste)/.test(text) || has('ನಮಸ್ಕಾರ', 'ಹಲೋ')) intent = 'greeting';

  return { district, theme, budget, days, travellers, month, season, type, intent };
}

export function recommendListings(listings = [], districts = [], entities = {}, limit = 3) {
  const themeByDistrict = new Map(districts.map((d) => [d.name, d.themes || []]));
  return listings
    .filter((l) => l.status === 'approved')
    .map((l) => {
      let score = Number(l.rating) || 0;
      const reasons = [];
      if (entities.district && l.district === entities.district) { score += 3; reasons.push(`in ${l.district}`); }
      if (entities.type && l.type === entities.type) { score += 2; reasons.push(entities.type); }
      if (entities.theme && (themeByDistrict.get(l.district) || []).includes(entities.theme)) { score += 2; reasons.push(`${entities.theme} district`); }
      if (entities.budget && l.price <= entities.budget) { score += 2; reasons.push(`within ${inr(entities.budget)}`); }
      if (l.verified) score += 0.5;
      return { listing: l, score, reasons };
    })
    .filter(({ listing: l }) => {
      if (entities.type && l.type !== entities.type) return false;
      if (entities.budget && entities.budget <= 5000 && l.price > entities.budget) return false;
      if (entities.district && entities.intent === 'booking' && l.district !== entities.district) return false;
      return true;
    })
    .sort((a, b) => b.score - a.score || a.listing.price - b.listing.price)
    .slice(0, limit);
}

export function recommendDistricts(districts = [], entities = {}, limit = 3) {
  return districts
    .map((d) => {
      let score = 0; const reasons = [];
      if (entities.district && d.name === entities.district) { score += 5; reasons.push('you asked for it'); }
      if (entities.theme && d.themes.includes(entities.theme)) { score += 3; reasons.push(entities.theme); }
      if (entities.month) {
        const winter = [10, 11, 12, 1, 2].includes(entities.month);
        if (winter && /Oct|Sep|Year/.test(d.bestSeason)) { score += 1; reasons.push(`best season ${d.bestSeason}`); }
        if ([6, 7, 8, 9].includes(entities.month) && ['Malnad', 'Coastal'].includes(d.region)) { score += 1; reasons.push('lush in monsoon'); }
      }
      if (entities.season === 'winter' && /Oct|Sep|Year/.test(d.bestSeason)) score += 1;
      return { district: d, score, reasons };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.district.name.localeCompare(b.district.name))
    .slice(0, limit);
}

export function buildItinerary(districts = [], listings = [], entities = {}) {
  const days = Math.min(14, Math.max(1, Number(entities.days) || 3));
  const travellers = Math.max(1, Number(entities.travellers) || 2);
  let chosen = [];
  if (entities.district) chosen = districts.filter((d) => d.name === entities.district);
  if (!chosen.length) chosen = recommendDistricts(districts, entities, Math.min(3, days)).map((x) => x.district);
  if (!chosen.length) chosen = districts.slice(0, Math.min(3, days));
  const planDays = [];
  for (let i = 0; i < days; i++) {
    const d = chosen[i % chosen.length];
    const places = d.places.slice(i % Math.max(1, d.places.length)).concat(d.places).slice(0, 2);
    const stay = listings.filter((l) => l.status === 'approved' && l.type === 'homestay' && l.district === d.name)
      .sort((a, b) => a.price - b.price)[0] || null;
    const experience = listings.filter((l) => l.status === 'approved' && l.district === d.name && l.type !== 'homestay')
      .sort((a, b) => b.rating - a.rating)[0] || null;
    planDays.push({ day: i + 1, district: d.name, districtId: d.id, places, stay: stay?.name || null, stayPrice: stay?.price || null, experience: experience?.name || null });
  }
  const estimate = estimateTripBudget({ days, travellers, style: entities.budget && entities.budget / Math.max(1, days * travellers) < 1800 ? 'budget' : 'comfort' });
  return { days: planDays, districtNames: [...new Set(planDays.map((d) => d.district))], travellers, totalEstimate: estimate.total, estimate };
}

/**
 * Smarter Guide Agent. Pure + synchronous; the chat UI fetches live weather
 * separately when intent === 'weather' (weatherDistrict names the place).
 * context carries { district, theme, budget, days, type } across follow-ups.
 */
export function guideReply(input, districts = [], listings = [], lang = 'en', context = {}) {
  const kn = lang === 'kn';
  const found = extractGuideEntities(input, districts);
  const entities = {
    district: found.district || context.district || null,
    theme: found.theme || context.theme || null,
    budget: found.budget || context.budget || null,
    days: found.days || context.days || null,
    travellers: found.travellers || context.travellers || null,
    month: found.month || context.month || null,
    season: found.season || context.season || null,
    type: found.type || context.type || null,
    intent: found.intent,
  };
  if (found.intent === 'cheaper') {
    entities.budget = Math.max(500, Math.round((context.budget || 2500) * 0.7));
    entities.intent = 'recommend';
  }
  const nextContext = { district: entities.district, theme: entities.theme, budget: entities.budget, days: entities.days, travellers: entities.travellers, month: entities.month, season: entities.season, type: entities.type };
  const districtByName = (name) => districts.find((d) => d.name === name);
  const recDistricts = recommendDistricts(districts, entities, 3);
  const recListings = recommendListings(listings, districts, entities, 3);
  const actions = [];
  const recommendations = [];
  const addDistrictAction = (d) => { if (d) actions.push({ type: 'district', label: kn ? `${d.name} ನೋಡಿ` : `View ${d.name}`, districtId: d.id, districtName: d.name }); };
  const addListingAction = (l) => actions.push({ type: 'listing', label: kn ? `${l.name} ಬುಕ್ ಮಾಡಿ` : `Book ${l.name}`, listingId: l.id, listingName: l.name });
  const reply = (text, extra = {}) => ({
    text,
    suggestions: recDistricts.map((x) => x.district.name),
    actions, recommendations, itinerary: null,
    context: nextContext, entities, intent: entities.intent, ...extra,
  });

  if (entities.intent === 'greeting') {
    recDistricts.length || recommendDistricts(districts, { theme: 'heritage' }, 3).forEach((x) => recDistricts.push(x));
    recDistricts.forEach((x) => addDistrictAction(x.district));
    return reply(kn
      ? 'ನಮಸ್ಕಾರ! ನಾನು ನಿಮ್ಮ ಸ್ಮಾರ್ಟ್ ಕರ್ನಾಟಕ ಮಾರ್ಗದರ್ಶಿ. ಉದಾಹರಣೆಗೆ “3 ದಿನ ಕೊಡಗು ಪ್ರವಾಸ ₹10000 ಒಳಗೆ”, “₹2000 ಒಳಗಿನ ಹೋಮ್‌ಸ್ಟೇಗಳು” ಅಥವಾ “ಕೊಡಗಿನಲ್ಲಿ ಹವಾಮಾನ ಹೇಗಿದೆ?” ಎಂದು ಕೇಳಿ.'
      : 'Namaste! I am your smarter Karnataka Guide. Try “3 day Kodagu trip under ₹10000”, “homestays under ₹2000”, or “weather in Kodagu?”');
  }

  if (entities.intent === 'safety') {
    const d = entities.district ? districtByName(entities.district) : null;
    if (d) addDistrictAction(d);
    return reply(kn
      ? `ಸುರಕ್ಷತಾ ಮೂಲಭೂತ ಅಂಶಗಳು: ಭಾರತದಲ್ಲಿ ಎಲ್ಲೆಡೆ ತುರ್ತು ಪರಿಸ್ಥಿತಿಗಳಿಗಾಗಿ 112 ಡಯಲ್ ಮಾಡಿ.${d ? ` ${d.name}: ${d.safetyTip}` : ' ಕಡಲತೀರಗಳಲ್ಲಿ ರಿಪ್ ಕರೆಂಟ್‌ಗಳು, ಘಾಟ್ ರಸ್ತೆಗಳಲ್ಲಿ ಮಂಜು, ವನ್ಯಜೀವಿಗಳಿಂದ ಅಂತರ ಕಾಯ್ದುಕೊಳ್ಳಿ.'} ನಿಮ್ಮ ಪ್ರವಾಸ ಯೋಜನೆಯನ್ನು ಕುಟುಂಬದೊಂದಿಗೆ ಹಂಚಿಕೊಳ್ಳಿ ಮತ್ತು ಪರಿಶೀಲಿಸಿದ ಪಟ್ಟಿಗಳಿಗೆ ಆದ್ಯತೆ ನೀಡಿ.`
      : `Safety basics: dial 112 for emergencies anywhere in India.${d ? ` In ${d.name}: ${d.safetyTip}` : ' Watch rip currents on beaches, fog on ghat roads, and keep distance from wildlife.'} Share your itinerary with family and prefer verified listings.`);
  }

  if (entities.intent === 'weather') {
    const d = entities.district ? districtByName(entities.district) : null;
    if (!d) return reply(kn ? 'ಯಾವ ಜಿಲ್ಲೆಯ ಹವಾಮಾನ ಬೇಕು? ಉದಾಹರಣೆಗೆ “ಕೊಡಗಿನಲ್ಲಿ ಹವಾಮಾನ” ಎಂದು ಕೇಳಿ.' : 'Which district’s weather would you like? For example, ask “weather in Kodagu”.');
    addDistrictAction(d);
    return reply(
      kn ? `${d.name} ಹವಾಮಾನವನ್ನು ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೇನೆ… ಉತ್ತಮ ಋತು: ${d.bestSeason}.` : `Checking live weather for ${d.name}… Best season there: ${d.bestSeason}.`,
      { weatherDistrict: d.name },
    );
  }

  if (entities.intent === 'itinerary') {
    const itinerary = buildItinerary(districts, listings, entities);
    itinerary.districtNames.forEach((name) => addDistrictAction(districtByName(name)));
    actions.push({ type: 'planner', label: kn ? 'ಪ್ರವಾಸ ಯೋಜಕಕ್ಕೆ ಸೇರಿಸಿ' : 'Add to Trip Planner', districts: itinerary.districtNames, days: itinerary.days.length });
    const lines = itinerary.days.map((d) => kn
      ? `ದಿನ ${d.day} — ${d.district}: ${d.places.join(', ')}${d.stay ? ` · ವಸತಿ: ${d.stay} (${inr(d.stayPrice)}/ರಾತ್ರಿ)` : ''}${d.experience ? ` · ಅನುಭವ: ${d.experience}` : ''}`
      : `Day ${d.day} — ${d.district}: ${d.places.join(', ')}${d.stay ? ` · Stay: ${d.stay} (${inr(d.stayPrice)}/night)` : ''}${d.experience ? ` · Try: ${d.experience}` : ''}`);
    const budgetNote = entities.budget
      ? (itinerary.totalEstimate <= entities.budget
        ? (kn ? `ಅಂದಾಜು ${inr(itinerary.totalEstimate)} ನಿಮ್ಮ ${inr(entities.budget)} ಬಜೆಟ್ ಒಳಗೆ ಇದೆ.` : `Estimated ${inr(itinerary.totalEstimate)} — within your ${inr(entities.budget)} budget.`)
        : (kn ? `ಅಂದಾಜು ${inr(itinerary.totalEstimate)} ನಿಮ್ಮ ${inr(entities.budget)} ಬಜೆಟ್‌ಗಿಂತ ಹೆಚ್ಚು; ಕಡಿಮೆ ದಿನಗಳು ಅಥವಾ ಬಜೆಟ್ ವಸತಿ ಆಯ್ಕೆಮಾಡಿ.` : `Estimated ${inr(itinerary.totalEstimate)} — above your ${inr(entities.budget)} budget; try fewer days or budget stays.`))
      : (kn ? `ಅಂದಾಜು ಒಟ್ಟು: ${inr(itinerary.totalEstimate)} (${itinerary.travellers} ಪ್ರಯಾಣಿಕರು).` : `Estimated total: ${inr(itinerary.totalEstimate)} for ${itinerary.travellers} traveller(s).`);
    return reply(`${kn ? 'ನಿಮ್ಮ ಯೋಜನೆ ಇಲ್ಲಿದೆ:' : 'Here is your plan:'}\n${lines.join('\n')}\n${budgetNote}`, { itinerary });
  }

  if (entities.intent === 'booking' || entities.intent === 'recommend' || found.intent === 'cheaper') {
    recListings.forEach(({ listing: l, reasons }) => {
      recommendations.push({ kind: 'listing', id: l.id, name: l.name, district: l.district, price: l.price, unit: l.unit, rating: l.rating, reason: reasons.join(', ') });
      addListingAction(l);
    });
    recDistricts.slice(0, 2).forEach((x) => addDistrictAction(x.district));
    if (recListings.length) {
      const list = recListings.map(({ listing: l, reasons }) => `${l.name} (${l.district}, ${inr(l.price)} ${l.unit}, ★${l.rating}${reasons.length ? ` — ${reasons.join(', ')}` : ''})`).join('; ');
      return reply(kn
        ? `ನಿಮಗಾಗಿ ಉತ್ತಮ ಆಯ್ಕೆಗಳು: ${list}. ಬುಕ್ ಮಾಡಲು ಕೆಳಗಿನ ಬಟನ್ ಒತ್ತಿ, ದಿನಾಂಕಗಳು ಮತ್ತು ಅತಿಥಿಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ, ಬೆಲೆ ವಿವರ ಪರಿಶೀಲಿಸಿ ಡೆಮೊ ಪಾವತಿಯೊಂದಿಗೆ ದೃಢೀಕರಿಸಿ.`
        : `Top picks for you: ${list}. Tap a booking button below, choose dates and guests, check the price breakup, then confirm with the simulated demo payment.`);
    }
    if (entities.district && entities.type) {
      const elsewhere = recommendListings(listings, districts, { ...entities, district: null }, 3);
      if (elsewhere.length) {
        elsewhere.forEach(({ listing: l, reasons }) => {
          recommendations.push({ kind: 'listing', id: l.id, name: l.name, district: l.district, price: l.price, unit: l.unit, rating: l.rating, reason: reasons.join(', ') });
          addListingAction(l);
        });
        const list = elsewhere.map(({ listing: l }) => `${l.name} (${l.district}, ${inr(l.price)} ${l.unit}, ★${l.rating})`).join('; ');
        return reply(kn
          ? `${entities.district} ಜಿಲ್ಲೆಯಲ್ಲಿ ಈಗ ${entities.type} ಪಟ್ಟಿ ಇಲ್ಲ. ಹತ್ತಿರದ ಆಯ್ಕೆಗಳು: ${list}.`
          : `There is no ${entities.type} listing in ${entities.district} yet. Closest options elsewhere: ${list}. Tap a booking button below to book one.`);
      }
    }
    if (recDistricts.length) {
      const list = recDistricts.map(({ district: d, reasons }) => `${d.name} (${d.places.slice(0, 2).join(', ')}; ${kn ? 'ಉತ್ತಮ ಋತು' : 'best'} ${d.bestSeason}${reasons.length ? ` — ${reasons.join(', ')}` : ''})`).join('; ');
      return reply(kn ? `ಈ ಜಿಲ್ಲೆಗಳನ್ನು ನೋಡಿ: ${list}.` : `Look at these districts: ${list}.`);
    }
    return reply(kn
      ? 'ಆ ಷರತ್ತುಗಳಿಗೆ ಹೊಂದಿಕೆಯಾಗುವ ಆಯ್ಕೆ ಸಿಗಲಿಲ್ಲ. ಬಜೆಟ್ ಹೆಚ್ಚಿಸಿ ಅಥವಾ ಬೇರೆ ಜಿಲ್ಲೆ/ವಿಷಯ ಪ್ರಯತ್ನಿಸಿ — ಉದಾಹರಣೆಗೆ “ಕಡಲತೀರ” ಅಥವಾ “ಬೆಟ್ಟಗಳು”.'
      : 'I could not find a match for those conditions. Try a higher budget or another district/theme — for example “beach” or “hills”.');
  }

  if (entities.district) {
    const d = districtByName(entities.district);
    if (d) {
      addDistrictAction(d);
      recListings.forEach(({ listing: l }) => addListingAction(l));
      return reply(kn
        ? `${d.name} (${d.region}) ${d.places.join(', ')} ಗೆ ಪ್ರಸಿದ್ಧವಾಗಿದೆ. ಉತ್ತಮ ಋತು: ${d.bestSeason}. ಸುರಕ್ಷತೆ: ${d.safetyTip}`
        : `${d.name} (${d.region}) is known for ${d.places.join(', ')}. Best season: ${d.bestSeason}. Safety tip: ${d.safetyTip}`);
    }
  }

  // Honest clarifying fallback instead of inventing an answer.
  return reply(kn
    ? 'ನಾನು ಇನ್ನಷ್ಟು ನಿಖರವಾಗಿ ಸಹಾಯ ಮಾಡಲು, ಹೇಳಿ: ಯಾವ ವಿಷಯ (ಕಡಲತೀರ / ಬೆಟ್ಟಗಳು / ಪರಂಪರೆ / ವನ್ಯಜೀವಿ / ಆಹಾರ), ಎಷ್ಟು ದಿನಗಳು, ಮತ್ತು ಬಜೆಟ್ ಎಷ್ಟು? ಉದಾಹರಣೆಗೆ “3 ದಿನ ಕಡಲತೀರ ಪ್ರವಾಸ ₹12000 ಒಳಗೆ”.'
    : 'To help precisely, tell me: which theme (beach / hills / heritage / wildlife / food), how many days, and your budget? For example, “3 day beach trip under ₹12000”.');
}
