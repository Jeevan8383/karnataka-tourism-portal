// Frontend API client for the Node.js + SQLite backend (server/).
// All portal data (accounts, bookings, listings, KYC, notifications, ...)
// now lives in the backend database — not in localStorage. Only the
// dark/light theme and EN|ಕನ್ನಡ language preferences stay in localStorage.
//
// In development, Vite proxies /api to the backend on port 4000.
// In the single-command demo, the backend serves the built frontend itself,
// so /api is same-origin either way.

export class ApiError extends Error {
  constructor(message, { status = 0, lockedSeconds = 0, offline = false } = {}) {
    super(message);
    this.status = status;
    this.lockedSeconds = lockedSeconds;
    this.offline = offline;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      'Cannot reach the backend server. Start it with "npm start" (or double-click START-PORTAL.bat), then retry.',
      { offline: true },
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status}).`, {
      status: res.status,
      lockedSeconds: data.lockedSeconds || 0,
    });
  }
  return data;
}

export const apiGet = (path) => api(path);
export const apiPost = (path, body = {}) => api(path, { method: 'POST', body });
export const apiPut = (path, body = {}) => api(path, { method: 'PUT', body });
export const apiDelete = (path, body) => api(path, { method: 'DELETE', body });
