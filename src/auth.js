// Password-policy helpers for the registration UI, plus the original
// PBKDF2 helpers kept for unit tests. Real account security now runs on
// the backend: scrypt password hashes, HttpOnly cookie sessions, lockout
// and role guards in server/ (see README "Account security").

export const PBKDF2_ITERATIONS = 120000;
export const GENERIC_LOGIN_ERROR = 'Invalid email or password. Please check your details and try again.';
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_MS = 60 * 1000;
export const REMEMBER_ME_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_ONLY_MS = 8 * 60 * 60 * 1000; // also cleared when the tab closes (sessionStorage)

const encoder = new TextEncoder();

export function bytesToHex(bytes) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function hexToBytes(hex) {
  const clean = String(hex || '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}
export function randomSaltHex(bytes = 16) {
  const buf = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

async function derive(password, saltHex, iterations) {
  const key = await globalThis.crypto.subtle.importKey('raw', encoder.encode(String(password)), 'PBKDF2', false, ['deriveBits']);
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(saltHex), iterations },
    key,
    256,
  );
  return bytesToHex(bits);
}

/** Hash a password for storage. Returns { algo, iterations, salt, hash }. */
export async function hashPassword(password, saltHex = randomSaltHex(), iterations = PBKDF2_ITERATIONS) {
  const hash = await derive(password, saltHex, iterations);
  return { algo: 'PBKDF2-SHA256', iterations, salt: saltHex, hash };
}

/** Constant-time-ish comparison of two hex strings. */
export function timingSafeEqualHex(a, b) {
  const x = String(a || ''), y = String(b || '');
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

export async function verifyPassword(password, record) {
  if (!record?.salt || !record?.hash) return false;
  const candidate = await derive(password, record.salt, record.iterations || PBKDF2_ITERATIONS);
  return timingSafeEqualHex(candidate, record.hash);
}

/** Password policy: min 8 chars, at least one letter and one number. */
export function passwordPolicy(password) {
  const pw = String(password || '');
  const errors = [];
  if (pw.length < 8) errors.push('Password must be at least 8 characters.');
  if (!/[A-Za-z]/.test(pw)) errors.push('Password must include at least one letter.');
  if (!/[0-9]/.test(pw)) errors.push('Password must include at least one number.');
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  score = Math.min(4, score);
  const label = score <= 1 ? 'Weak' : score === 2 ? 'Fair' : score === 3 ? 'Good' : 'Strong';
  return { ok: errors.length === 0, errors, score, label };
}

export const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
export const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));

/** Validate a registration form. existingUsers: array with .email fields. */
export function validateRegistration(input = {}, existingUsers = []) {
  const errors = [];
  const role = input.role || 'user';
  if (!['user', 'business'].includes(role)) errors.push('Only tourist and business accounts can register here.');
  if (String(input.name || '').trim().length < 3) errors.push('Please enter your full name.');
  if (!isValidEmail(input.email)) errors.push('Please enter a valid email address.');
  if (existingUsers.some((u) => normalizeEmail(u.email) === normalizeEmail(input.email)))
    errors.push('An account with this email already exists. Please sign in instead.');
  errors.push(...passwordPolicy(input.password).errors);
  if (input.password !== input.confirmPassword) errors.push('Passwords do not match.');
  if (role === 'business') {
    if (String(input.businessName || '').trim().length < 3) errors.push('Please enter your business name.');
    if (!String(input.businessType || '').trim()) errors.push('Please choose a business type.');
    if (!String(input.district || '').trim()) errors.push('Please choose your district.');
  }
  return errors;
}

/** Build a storable user record (hashed password, never plaintext). */
export async function createUserRecord(input, existingUsers = []) {
  const errors = validateRegistration(input, existingUsers);
  if (errors.length) return { ok: false, errors, error: errors.join(' ') };
  const credential = await hashPassword(input.password);
  const user = {
    id: 'u-' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36),
    name: String(input.name).trim(),
    email: normalizeEmail(input.email),
    role: input.role || 'user',
    isDemo: false,
    createdAt: new Date().toISOString(),
    credential,
  };
  if (user.role === 'business') {
    user.businessName = String(input.businessName).trim();
    user.businessType = input.businessType;
    user.district = input.district;
  }
  return { ok: true, user };
}

export function publicUser(user) {
  if (!user) return null;
  const { credential, password, ...safe } = user;
  return safe;
}

/**
 * Authenticate against hashed user records. Always returns the same generic
 * error for unknown email, wrong password and wrong portal, so the response
 * does not reveal whether an account exists.
 */
export async function authenticateHashed(users, email, password, role) {
  const user = (users || []).find((u) => normalizeEmail(u.email) === normalizeEmail(email));
  if (!user || (role && user.role !== role)) {
    // Still run a dummy derivation so timing does not reveal account existence.
    await derive(String(password || ''), '00'.repeat(16), PBKDF2_ITERATIONS).catch(() => {});
    return { ok: false, error: GENERIC_LOGIN_ERROR };
  }
  const ok = await verifyPassword(password, user.credential);
  if (!ok) return { ok: false, error: GENERIC_LOGIN_ERROR };
  return { ok: true, user: publicUser(user) };
}

// --- Failed-attempt lockout (pure state transitions, easy to test) ---
export function recordFailedAttempt(state, now = Date.now()) {
  const prev = state && state.lockedUntil > now ? state : { failures: state?.failures || 0, lockedUntil: 0 };
  const failures = (prev.failures || 0) + 1;
  return { failures, lockedUntil: failures >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_MS : 0, lastFailureAt: now };
}
export function clearFailedAttempts() {
  return { failures: 0, lockedUntil: 0, lastFailureAt: 0 };
}
export function isLockedOut(state, now = Date.now()) {
  return Boolean(state?.lockedUntil && state.lockedUntil > now);
}
export function lockoutRemainingSeconds(state, now = Date.now()) {
  if (!isLockedOut(state, now)) return 0;
  return Math.ceil((state.lockedUntil - now) / 1000);
}

// --- Sessions ---
export function createSession(user, remember = false, now = Date.now()) {
  return {
    ...publicUser(user),
    issuedAt: now,
    expiresAt: now + (remember ? REMEMBER_ME_MS : SESSION_ONLY_MS),
    remember: Boolean(remember),
  };
}
export function isSessionExpired(session, now = Date.now()) {
  return !session || !session.expiresAt || session.expiresAt <= now;
}
