import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, apiDelete, apiGet, apiPost, apiPut, ApiError } from './api.js';

// Portal state now lives in the backend SQLite database (server/).
// This store loads districts/listings/trips/reviews from the REST API,
// restores the session from the HttpOnly cookie via GET /api/auth/me,
// and sends every mutation to the API, refreshing state from responses.
// Only theme/language preferences remain in localStorage (preferences.jsx).
const PortalContext = createContext(null);
export const usePortal = () => useContext(PortalContext);

const EMPTY = {
  session: null,
  districts: [],
  listings: [],
  trips: [],
  bookings: [],
  reviews: [],
  kyc: [],
  favourites: { districts: [], listings: [] },
  planner: { districts: ['Kodagu', 'Mysuru'], days: 3, travellers: 2, style: 'comfort' },
  notifications: [],
  analytics: null,
};

function browserNotify(title, message) {
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body: message });
    }
  } catch { /* browser notifications are optional */ }
}

export function PortalProvider({ children }) {
  const [state, setState] = useState(EMPTY);
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const stateRef = useRef(state);
  stateRef.current = state;
  const plannerTimer = useRef(null);

  const patch = useCallback((next) => {
    setState((s) => {
      const merged = typeof next === 'function' ? next(s) : { ...s, ...next };
      stateRef.current = merged;
      return merged;
    });
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!stateRef.current.session) return;
    try {
      const { notifications } = await apiGet('/notifications');
      patch({ notifications });
    } catch { /* bell refresh is best-effort */ }
  }, [patch]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      let session = null;
      try {
        session = (await apiGet('/auth/me')).user;
      } catch (e) {
        if (e.status !== 401) throw e;
      }
      const [districts, listings, trips, reviews] = await Promise.all([
        apiGet('/districts'), apiGet('/listings'), apiGet('/trips'), apiGet('/reviews'),
      ]);
      const next = {
        ...EMPTY,
        session,
        districts: districts.districts,
        listings: listings.listings,
        trips: trips.trips,
        reviews: reviews.reviews,
      };
      if (session) {
        const [bookings, favourites, planner, notifications] = await Promise.all([
          apiGet('/bookings'), apiGet('/favourites'), apiGet('/planner'), apiGet('/notifications'),
        ]);
        next.bookings = bookings.bookings;
        next.favourites = favourites.favourites;
        if (planner.planner) next.planner = planner.planner;
        next.notifications = notifications.notifications;
        if (session.role === 'business' || session.role === 'admin') {
          next.kyc = (await apiGet('/kyc')).kyc;
        }
        if (session.role === 'admin') {
          next.analytics = (await apiGet('/admin/analytics')).analytics;
        }
      }
      stateRef.current = next;
      setState(next);
      setLoadError('');
      return next;
    } catch (e) {
      setLoadError(e instanceof ApiError ? e.message : 'Could not load the portal. Please retry.');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  const announce = (title, message) => { setToast(title); browserNotify(title, message); };
  const failResult = (e) => ({
    ok: false,
    error: e instanceof ApiError ? e.message : 'Something went wrong. Please try again.',
    lockedSeconds: e instanceof ApiError ? e.lockedSeconds : 0,
  });

  const apiValue = useMemo(() => ({
    ...state,
    toast,
    loading,
    loadError,
    retryLoad: loadAll,
    refresh: loadAll,
    notify: setToast,
    users: [],
    myNotifications: state.notifications || [],
    unreadCount: (state.notifications || []).filter((n) => !n.read).length,

    // ---- Auth (server-side scrypt hashes, HttpOnly cookie session) ----
    async login(email, password, role, remember = false) {
      try {
        const { user } = await apiPost('/auth/login', { email, password, role, remember });
        patch({ session: user });
        stateRef.current = { ...stateRef.current, session: user };
        await loadAll();
        return { ok: true, user };
      } catch (e) { return failResult(e); }
    },
    async logout() {
      try { await apiPost('/auth/logout'); } catch { /* clear locally anyway */ }
      stateRef.current = { ...EMPTY, districts: stateRef.current.districts };
      setState(stateRef.current);
      await loadAll();
    },
    async register(input) {
      try {
        const { user } = await apiPost('/auth/register', input);
        patch({ session: user });
        stateRef.current = { ...stateRef.current, session: user };
        await loadAll();
        return { ok: true, user };
      } catch (e) { return failResult(e); }
    },
    async changePassword(currentPassword, newPassword, confirmPassword) {
      try {
        await apiPost('/auth/change-password', { currentPassword, newPassword, confirmPassword });
        await refreshNotifications();
        return { ok: true };
      } catch (e) { return failResult(e); }
    },
    async deleteAccount(password) {
      try {
        await apiDelete('/auth/account', { password });
        stateRef.current = EMPTY;
        setState(EMPTY);
        await loadAll();
        return { ok: true };
      } catch (e) { return failResult(e); }
    },

    // ---- Notifications (stored in the database, per user) ----
    async markNotificationRead(id) {
      patch((s) => ({ ...s, notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) }));
      try { await apiPost(`/notifications/${encodeURIComponent(id)}/read`); } catch { /* optimistic */ }
    },
    async markAllNotificationsRead() {
      patch((s) => ({ ...s, notifications: s.notifications.map((n) => ({ ...n, read: true })) }));
      try { await apiPost('/notifications/read-all'); } catch { /* optimistic */ }
    },
    async clearNotifications() {
      patch({ notifications: [] });
      try { await apiDelete('/notifications'); } catch { /* optimistic */ }
    },

    // ---- Trip planner (saved to the database, debounced) ----
    setPlanner(patchPlanner) {
      const planner = { ...(stateRef.current.planner || {}), ...patchPlanner };
      patch({ planner });
      clearTimeout(plannerTimer.current);
      plannerTimer.current = setTimeout(() => {
        apiPost('/planner', planner)
          .then(({ planner: saved }) => patch({ planner: saved }))
          .catch(() => setToast('Could not save your trip plan — is the backend running?'));
      }, 500);
    },
    async addToPlanner(districtNames, days) {
      const current = stateRef.current.planner?.districts || [];
      const merged = [...current];
      for (const name of districtNames || []) if (!merged.includes(name)) merged.push(name);
      const planner = { ...(stateRef.current.planner || {}), districts: merged, ...(days ? { days } : {}) };
      patch({ planner });
      try {
        const { planner: saved } = await apiPost('/planner', planner);
        patch({ planner: saved });
      } catch { setToast('Could not save your trip plan — is the backend running?'); }
    },

    async toggleFavourite(kind, id) {
      const list = stateRef.current.favourites[kind] || [];
      const isFav = list.includes(id);
      patch((s) => ({
        ...s,
        favourites: { ...s.favourites, [kind]: isFav ? list.filter((x) => x !== id) : [...list, id] },
      }));
      try {
        if (isFav) await apiDelete(`/favourites/${kind}/${encodeURIComponent(id)}`);
        else await apiPost('/favourites', { kind, itemId: id });
      } catch {
        patch((s) => ({ ...s, favourites: { ...s.favourites, [kind]: list } }));
        setToast('Could not update favourites — is the backend running?');
      }
    },

    // ---- Bookings ----
    async addBooking({ listing, details, payment }) {
      const isTrip = listing.type === 'trip';
      const { booking } = await apiPost('/bookings', {
        ...(isTrip ? { tripId: listing.id } : { listingId: listing.id }),
        details,
        payment,
      });
      patch((s) => ({ ...s, bookings: [booking, ...s.bookings] }));
      announce('Booking confirmed', `${booking.listingName} · ${booking.id}`);
      await refreshNotifications();
      return booking;
    },
    async setBookingStatus(id, status) {
      try {
        const { booking } = status === 'cancelled' && stateRef.current.session?.role === 'user'
          ? await apiPost(`/bookings/${encodeURIComponent(id)}/cancel`)
          : await apiPost(`/bookings/${encodeURIComponent(id)}/status`, { status });
        patch((s) => ({ ...s, bookings: s.bookings.map((b) => (b.id === id ? booking : b)) }));
        await refreshNotifications();
        return '';
      } catch (e) {
        return e instanceof ApiError ? e.message : 'Could not update the booking.';
      }
    },

    async addReview(listingId, rating, text) {
      const { review } = await apiPost('/reviews', { listingId, rating: Number(rating), text });
      patch((s) => ({ ...s, reviews: [review, ...s.reviews.filter((r) => r.id !== review.id)] }));
      return review;
    },

    // ---- Business listings ----
    async saveListing(data, existingId) {
      const { listing } = existingId
        ? await apiPut(`/listings/${encodeURIComponent(existingId)}`, data)
        : await apiPost('/listings', data);
      patch((s) => ({
        ...s,
        listings: existingId
          ? s.listings.map((l) => (l.id === existingId ? listing : l))
          : [listing, ...s.listings],
      }));
      return listing.id;
    },
    async deleteListing(id) {
      await apiDelete(`/listings/${encodeURIComponent(id)}`);
      patch((s) => ({ ...s, listings: s.listings.filter((l) => l.id !== id) }));
    },
    async setListingStatus(id, status) {
      const { listing } = await apiPost(`/admin/listings/${encodeURIComponent(id)}/status`, { status });
      patch((s) => ({ ...s, listings: s.listings.map((l) => (l.id === id ? listing : l)) }));
      await refreshNotifications();
    },

    // ---- KYC ----
    async submitKyc(data) {
      const { kyc } = await apiPost('/kyc', data);
      patch((s) => ({ ...s, kyc: [kyc, ...s.kyc.filter((k) => k.email !== kyc.email)] }));
      return kyc;
    },
    async setKycStatus(id, status) {
      const { kyc } = await apiPost(`/admin/kyc/${encodeURIComponent(id)}/status`, { status });
      patch((s) => ({ ...s, kyc: s.kyc.map((k) => (k.id === id ? kyc : k)) }));
      await refreshNotifications();
    },

    // ---- Admin districts & trips ----
    async saveDistrict(data, existingId) {
      const { district } = existingId
        ? await apiPut(`/admin/districts/${encodeURIComponent(existingId)}`, data)
        : await apiPost('/admin/districts', data);
      patch((s) => ({
        ...s,
        districts: existingId
          ? s.districts.map((d) => (d.id === existingId ? district : d))
          : [...s.districts, district],
      }));
      return district.id;
    },
    async saveTrip(data, existingId) {
      const { trip } = existingId
        ? await apiPut(`/admin/trips/${encodeURIComponent(existingId)}`, data)
        : await apiPost('/admin/trips', data);
      patch((s) => ({
        ...s,
        trips: existingId ? s.trips.map((t) => (t.id === existingId ? trip : t)) : [trip, ...s.trips],
      }));
      await refreshNotifications();
      return trip.id;
    },
    async deleteTrip(id) {
      await apiDelete(`/admin/trips/${encodeURIComponent(id)}`);
      patch((s) => ({ ...s, trips: s.trips.filter((t) => t.id !== id) }));
    },
  }), [state, toast, loading, loadError, loadAll, patch, refreshNotifications]);

  return React.createElement(PortalContext.Provider, { value: apiValue }, children);
}
