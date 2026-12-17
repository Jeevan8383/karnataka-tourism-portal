import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BadgeCheck, Bell, CheckCheck, CloudSun, ExternalLink, Heart, MapPin, MessageCircle, Navigation, RefreshCw, Send, Star, Trash2, X } from 'lucide-react';
import { fetchDistrictWeather, googleDirectionsUrl, googleMapsUrl, guideReply, inr, listingCoords, osmEmbedUrl, weatherCodeLabel, weatherTip } from './logic.js';
import { usePortal } from './store.js';
import { usePreferences } from './preferences.jsx';

export const TYPE_LABEL = { homestay: 'Homestay', guide: 'Guide', cultural: 'Cultural Business', trip: 'Curated Trip' };

export function Stars({ rating }) {
  return <span className="stars" aria-label={`Rated ${rating} out of 5`}><Star size={15} fill="currentColor" /> {Number(rating).toFixed(1)}</span>;
}

export function Empty({ title, text }) {
  return <div className="empty" role="status"><div className="empty-emoji">🧭</div><h3>{title}</h3><p>{text}</p></div>;
}

export function Field({ label, children, hint }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function DistrictCard({ district }) {
  const { favourites, toggleFavourite, notify } = usePortal();
  const { t } = usePreferences();
  const fav = favourites.districts.includes(district.id);
  return (
    <article className="card">
      <div className="card-hero district-hero"><span>{district.name.slice(0, 2).toUpperCase()}</span>
        <button className={`fav-btn ${fav ? 'active' : ''}`} aria-label={`${fav ? t('Remove from favourites') : t('Save to favourites')}: ${district.name}`}
          onClick={() => { toggleFavourite('districts', district.id); notify(fav ? t('Removed from favourites') : `${district.name} ${t('saved to favourites')}`); }}>
          <Heart size={18} fill={fav ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="card-body">
        <p className="eyebrow"><MapPin size={14} /> {district.region}</p>
        <h3>{district.name}</h3>
        <p>{district.description}</p>
        <p className="muted"><strong>{t('Famous for')}:</strong> {district.places.join(' · ')}</p>
        <div className="tags">{district.themes.map((t) => <span key={t} className="tag">{t}</span>)}<span className="tag soft">{district.bestSeason}</span></div>
        <Link className="btn secondary" to={`/districts/${district.id}`}>{t('Explore district')}</Link>
      </div>
    </article>
  );
}

export function ListingCard({ listing }) {
  const { favourites, toggleFavourite, notify } = usePortal();
  const { t } = usePreferences();
  const fav = favourites.listings.includes(listing.id);
  return (
    <article className="card">
      <div className="card-hero listing-hero"><span className="hero-emoji" aria-hidden="true">{listing.emoji}</span>
        <button className={`fav-btn ${fav ? 'active' : ''}`} aria-label={`${fav ? t('Remove from favourites') : t('Save to favourites')}: ${listing.name}`}
          onClick={() => { toggleFavourite('listings', listing.id); notify(fav ? t('Removed from favourites') : `${listing.name} ${t('saved to favourites')}`); }}>
          <Heart size={18} fill={fav ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="card-body">
        <p className="eyebrow">{t(TYPE_LABEL[listing.type])} · {listing.district} {listing.verified && <span className="verified"><BadgeCheck size={14} /> {t('Verified')}</span>}</p>
        <h3>{listing.name}</h3>
        <p>{listing.description}</p>
        <div className="row between"><Stars rating={listing.rating} /><span className="muted">{listing.reviewsCount} {t('reviews')}</span></div>
        <div className="row between price-row"><strong>{inr(listing.price)} <small>{listing.unit}</small></strong></div>
        <div className="row gap">
          <Link className="btn primary grow" to={`/listing/${listing.id}`}>{t('View & Book')}</Link>
          <a className="btn ghost" href={`https://wa.me/91${listing.phone}?text=${encodeURIComponent('Hello, I found ' + listing.name + ' on the Karnataka Tourism Portal and would like to know more.')}`} target="_blank" rel="noreferrer" aria-label={`Chat with ${listing.name} on WhatsApp`}>
            <MessageCircle size={17} /> {t('Chat')}
          </a>
        </div>
      </div>
    </article>
  );
}

// --- Maps (OpenStreetMap embed + Google Maps links, no API key) ---
export function MapPanel({ title, query, lat, lng, compact = false }) {
  const { t } = usePreferences();
  const hasCoords = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && lat != null;
  const searchQuery = query || title;
  return (
    <section className={`panel map-panel ${compact ? 'compact' : ''}`} aria-label={`${t('Map')}: ${title}`}>
      <div className="row between wrap">
        <h2><MapPin size={18} /> {t('Map')} — {title}</h2>
        <div className="row gap wrap">
          <a className="btn secondary" href={googleMapsUrl(searchQuery)} target="_blank" rel="noreferrer">
            <ExternalLink size={15} /> {t('Open in Google Maps')}
          </a>
          <a className="btn primary" href={googleDirectionsUrl(searchQuery)} target="_blank" rel="noreferrer">
            <Navigation size={15} /> {t('Get Directions')}
          </a>
        </div>
      </div>
      {hasCoords ? (
        <iframe
          className="map-frame"
          title={`${t('Map of')} ${title}`}
          src={osmEmbedUrl(lat, lng, compact ? 0.09 : 0.18)}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      ) : (
        <p className="muted">{t('Map coordinates are not available for this place yet. Use the Google Maps links above.')}</p>
      )}
      <p className="muted small">{t('Map data © OpenStreetMap contributors. If you are offline, the map may not load — directions links will work when you are back online.')}</p>
    </section>
  );
}

// --- Live weather (Open-Meteo, no API key, 30-minute cache) ---
export function WeatherPanel({ place }) {
  const { lang, t } = usePreferences();
  const [state, setState] = useState({ status: 'loading' });

  const load = async (force = false) => {
    setState({ status: 'loading' });
    try {
      const res = await fetchDistrictWeather(place, { storage: window.localStorage, force });
      setState({ status: 'ok', ...res });
    } catch {
      setState({ status: 'error' });
    }
  };
  useEffect(() => { load(false); }, [place?.id, place?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = state.data?.current;
  const today = state.data?.daily?.[0];
  return (
    <section className="panel weather-panel" aria-label={`${t('Weather in')} ${place.name}`}>
      <div className="row between wrap">
        <h2><CloudSun size={19} /> {t('Weather in')} {place.name}</h2>
        <button type="button" className="btn ghost" onClick={() => load(true)} disabled={state.status === 'loading'}>
          <RefreshCw size={15} /> {t('Refresh')}
        </button>
      </div>
      {state.status === 'loading' && <p className="muted" role="status">{t('Loading live weather…')}</p>}
      {state.status === 'error' && (
        <div>
          <p className="alert error" role="alert">{t('Live weather could not be loaded (you may be offline).')}</p>
          <p>{t('Seasonal guidance:')} {t('Best season')} — {place.bestSeason || '—'}. {weatherTip({}, lang)}</p>
          <button type="button" className="btn secondary" onClick={() => load(true)}>{t('Retry')}</button>
        </div>
      )}
      {state.status === 'ok' && current && (
        <>
          <div className="weather-now">
            <strong className="weather-temp">{Math.round(current.temperature)}°C</strong>
            <div>
              <p><strong>{weatherCodeLabel(current.weatherCode, lang)}</strong></p>
              <p className="muted">
                {t('Feels like')} {Math.round(current.feelsLike)}°C · {t('Humidity')} {Math.round(current.humidity)}% · {t('Wind')} {Math.round(current.windSpeed)} km/h
              </p>
            </div>
          </div>
          <p className="weather-tip">💡 {weatherTip({ weatherCode: current.weatherCode, temperature: current.temperature, rainChance: today?.rainChance, windSpeed: current.windSpeed }, lang)}</p>
          <div className="grid three weather-days">
            {(state.data.daily || []).map((d) => (
              <article key={d.date} className="weather-day">
                <strong>{new Date(`${d.date}T00:00:00`).toLocaleDateString(lang === 'kn' ? 'kn-IN' : 'en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
                <span>{weatherCodeLabel(d.weatherCode, lang)}</span>
                <span>{Math.round(d.max)}° / {Math.round(d.min)}°C</span>
                <span className="muted">🌧 {t('Rain chance')} {d.rainChance == null ? '—' : `${Math.round(d.rainChance)}%`}</span>
              </article>
            ))}
          </div>
          <p className="muted small">
            {t('Live data from Open-Meteo')}{state.fromCache ? ` · ${t('cached (refreshes every 30 minutes)')}` : ''}.
          </p>
        </>
      )}
    </section>
  );
}

// --- Notification centre (header bell, persisted per user) ---
export function NotificationCentre() {
  const portal = usePortal();
  const { t } = usePreferences();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [permission, setPermission] = useState(() => (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'));
  if (!portal.session) return null;
  const items = portal.myNotifications || [];

  const openItem = (n) => {
    portal.markNotificationRead(n.id);
    setOpen(false);
    if (n.link) navigate(n.link);
  };
  const enableBrowser = async () => {
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      portal.notify(result === 'granted' ? t('Browser notifications enabled') : t('Browser notifications not enabled'));
    } catch {
      portal.notify(t('Browser notifications are not available here'));
    }
  };

  return (
    <div className="notification-centre">
      <button type="button" className="btn ghost bell-btn" aria-label={`${t('Notifications')}${portal.unreadCount ? ` (${portal.unreadCount} ${t('unread')})` : ''}`}
        aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Bell size={18} />
        {portal.unreadCount > 0 && <span className="bell-badge">{portal.unreadCount > 9 ? '9+' : portal.unreadCount}</span>}
      </button>
      {open && (
        <section className="notification-panel" aria-label={t('Notifications')}>
          <header className="row between">
            <strong>🔔 {t('Notifications')}</strong>
            <button type="button" className="btn ghost" aria-label={t('Close notifications')} onClick={() => setOpen(false)}><X size={16} /></button>
          </header>
          <div className="row gap wrap notification-tools">
            <button type="button" className="btn secondary" onClick={portal.markAllNotificationsRead} disabled={!items.some((n) => !n.read)}>
              <CheckCheck size={15} /> {t('Mark all read')}
            </button>
            <button type="button" className="btn ghost" onClick={portal.clearNotifications} disabled={!items.length}>
              <Trash2 size={15} /> {t('Clear')}
            </button>
            {permission === 'default' && (
              <button type="button" className="btn ghost" onClick={enableBrowser}>{t('Enable browser notifications')}</button>
            )}
          </div>
          {items.length === 0
            ? <p className="muted center">{t('No notifications yet. Booking and approval updates will appear here.')}</p>
            : (
              <ul className="notification-list">
                {items.map((n) => (
                  <li key={n.id} className={n.read ? 'notification read' : 'notification unread'}>
                    <button type="button" className="notification-main" onClick={() => openItem(n)}>
                      <strong>{n.title}</strong>
                      <span>{n.message}</span>
                      <small className="muted">
                        {new Date(n.createdAt).toLocaleString()} · {n.demoChannel || t('Demo email/SMS (simulated)')}
                      </small>
                    </button>
                    {!n.read && (
                      <button type="button" className="btn ghost" onClick={() => portal.markNotificationRead(n.id)}>{t('Mark read')}</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          <p className="muted small">{t('Email/SMS/WhatsApp alerts are simulated for this demo — notifications above are real in-app records.')}</p>
        </section>
      )}
    </div>
  );
}

// --- Smarter Guide Agent chat ---
const CHIPS_EN = ['Plan my trip', 'Beach places', 'Homestays under ₹2000', 'Weather in Kodagu', 'Safety tips', '3 day Kodagu trip under ₹10000'];
const CHIPS_KN = ['ನನ್ನ ಪ್ರವಾಸ ಯೋಜಿಸಿ', 'ಕಡಲತೀರ ಸ್ಥಳಗಳು', '₹2000 ಒಳಗಿನ ಹೋಮ್‌ಸ್ಟೇಗಳು', 'ಕೊಡಗಿನಲ್ಲಿ ಹವಾಮಾನ', 'ಸುರಕ್ಷತಾ ಸಲಹೆಗಳು', '₹10000 ಒಳಗೆ 3 ದಿನ ಕೊಡಗು ಪ್ರವಾಸ'];

export function GuideAgent() {
  const portal = usePortal();
  const { districts, listings, session } = portal;
  const { lang, t } = usePreferences();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [context, setContext] = useState({});
  const [messages, setMessages] = useState([
    { from: 'agent', greeting: true, text: 'Namaste! I am your smarter Karnataka Guide Agent. Ask me to plan a trip, find stays within a budget, or check live weather.' },
  ]);
  const endRef = useRef(null);
  const scroll = () => setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);

  const ask = async (raw) => {
    const q = (raw ?? input).trim();
    if (!q) return;
    const res = guideReply(q, districts, listings, lang, context);
    setContext(res.context || {});
    setMessages((m) => [...m, { from: 'user', text: q }, { from: 'agent', text: res.text, actions: res.actions, itinerary: res.itinerary }]);
    setInput('');
    scroll();
    if (res.intent === 'weather' && res.weatherDistrict) {
      const place = districts.find((d) => d.name === res.weatherDistrict);
      try {
        const { data } = await fetchDistrictWeather(place, { storage: window.localStorage });
        const c = data.current;
        const today = data.daily?.[0];
        const text = lang === 'kn'
          ? `${place.name}: ಈಗ ${Math.round(c.temperature)}°C, ${weatherCodeLabel(c.weatherCode, 'kn')}. ಅನುಭವ ${Math.round(c.feelsLike)}°C, ಆರ್ದ್ರತೆ ${Math.round(c.humidity)}%, ಗಾಳಿ ${Math.round(c.windSpeed)} km/h. ಇಂದು ${Math.round(today.max)}°/${Math.round(today.min)}°C, ಮಳೆ ಸಾಧ್ಯತೆ ${Math.round(today.rainChance ?? 0)}%. ${weatherTip({ weatherCode: c.weatherCode, temperature: c.temperature, rainChance: today?.rainChance, windSpeed: c.windSpeed }, 'kn')}`
          : `${place.name} right now: ${Math.round(c.temperature)}°C, ${weatherCodeLabel(c.weatherCode, 'en')}. Feels like ${Math.round(c.feelsLike)}°C, humidity ${Math.round(c.humidity)}%, wind ${Math.round(c.windSpeed)} km/h. Today ${Math.round(today.max)}°/${Math.round(today.min)}°C, rain chance ${Math.round(today.rainChance ?? 0)}%. ${weatherTip({ weatherCode: c.weatherCode, temperature: c.temperature, rainChance: today?.rainChance, windSpeed: c.windSpeed }, 'en')}`;
        setMessages((m) => [...m, { from: 'agent', text, actions: res.actions }]);
      } catch {
        setMessages((m) => [...m, {
          from: 'agent',
          text: lang === 'kn'
            ? `ಕ್ಷಮಿಸಿ, ಲೈವ್ ಹವಾಮಾನ ಲೋಡ್ ಆಗಲಿಲ್ಲ (ಆಫ್‌ಲೈನ್ ಇರಬಹುದು). ${place.name} ಉತ್ತಮ ಋತು: ${place.bestSeason}. ಜಿಲ್ಲೆ ಪುಟದಲ್ಲಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.`
            : `Sorry, live weather could not load (you may be offline). Best season for ${place.name}: ${place.bestSeason}. Please retry on the district page.`,
          actions: res.actions,
        }]);
      }
      scroll();
    }
  };

  const runAction = (action) => {
    if (!session || session.role !== 'user') {
      portal.notify(t('Please sign in as a Tourist to open districts, bookings and the trip planner.'));
      setOpen(false);
      navigate('/login/user');
      return;
    }
    setOpen(false);
    if (action.type === 'district') navigate(`/districts/${action.districtId}`);
    else if (action.type === 'listing') navigate(`/listing/${action.listingId}`);
    else if (action.type === 'planner') {
      portal.addToPlanner(action.districts || [], action.days);
      portal.notify(t('Added to your Trip Planner'));
      navigate('/planner');
    } else navigate('/explore');
  };

  const chips = lang === 'kn' ? CHIPS_KN : CHIPS_EN;
  return (
    <>
      <button className="guide-fab" onClick={() => setOpen((o) => !o)} aria-label={open ? t('Close Guide Agent') : t('Open Karnataka Guide Agent')}>
        {open ? <X size={22} /> : <MessageCircle size={22} />}<span>{t('Guide Agent')}</span>
      </button>
      {open && (
        <section className="guide-panel" aria-label={t('Karnataka Guide Agent')}>
          <header><strong>🧭 {t('Karnataka Guide Agent')}</strong><span>{t('Smarter demo assistant — themes, budgets, itineraries, live weather')}</span></header>
          <div className="guide-messages">
            {messages.map((m, i) => (
              <div key={i} className={`bubble ${m.from}`}>
                <p style={{ whiteSpace: 'pre-line' }}>{m.greeting ? t('Namaste! I am your smarter Karnataka Guide Agent. Ask me to plan a trip, find stays within a budget, or check live weather.') : m.text}</p>
                {m.actions?.length > 0 && (
                  <div className="guide-actions">
                    {m.actions.map((a, j) => (
                      <button key={`${a.type}-${a.districtId || a.listingId || j}`} type="button" className="chip action-chip" onClick={() => runAction(a)}>{a.label}</button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div ref={endRef} />
          </div>
          <div className="chips">{chips.map((c) => <button key={c} className="chip" onClick={() => ask(c)}>{c}</button>)}</div>
          <form className="guide-form" onSubmit={(e) => { e.preventDefault(); ask(); }}>
            <label className="sr-only" htmlFor="guide-input">{t('Ask the Guide Agent')}</label>
            <input id="guide-input" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('Ask about districts, budgets, weather, booking…')} />
            <button className="btn primary" type="submit" aria-label={t('Send question')}><Send size={16} /></button>
          </form>
        </section>
      )}
    </>
  );
}

export function useSearchParamsState() {
  return useMemo(() => ({}), []);
}
