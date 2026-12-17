import React, { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { Languages, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { canAccess } from './logic.js';
import { PortalProvider, usePortal } from './store.js';
import { PreferenceProvider, usePreferences } from './preferences.jsx';
import { Empty, Field, GuideAgent, NotificationCentre } from './components.jsx';
import { passwordPolicy } from './auth.js';
import { DistrictDetail, Districts, Explore, Favourites, Home, ListingDetail, MyBookings, Planner, Safety, Trips } from './views.jsx';
import { AdminApprovals, AdminBookings, AdminDistricts, AdminHome, AdminTrips, BusinessBookings, BusinessHome, BusinessKyc, BusinessListings, ListingForm } from './portals.jsx';

const ROLE_HOME = { user: '/home', business: '/business', admin: '/admin' };
const ROLE_LABEL = { user: 'Tourist', business: 'Business', admin: 'Admin' };
const DEMO = {
  user: { email: 'tourist@karnataka.demo', password: 'DemoUser123', title: 'Tourist / User Login', blurb: 'Explore districts, book homestays, guides and cultural experiences.' },
  business: { email: 'business@karnataka.demo', password: 'Business123', title: 'Business Login', blurb: 'Manage listings, bookings and KYC for your local tourism business.' },
  admin: { email: 'admin@karnataka.demo', password: 'Admin123', title: 'Admin Login', blurb: 'Analytics, approvals, district management and curated trips.' },
};

function Guard({ roles, children }) {
  const { session } = usePortal();
  if (!session) return <Navigate to="/login" replace />;
  if (!canAccess(session, roles)) return <Navigate to={ROLE_HOME[session.role]} replace />;
  return children;
}

const NAV = {
  user: [
    ['/home', 'Home'], ['/districts', 'Districts'], ['/explore', 'Explore & Book'],
    ['/trips', 'Curated Trips'], ['/planner', 'Trip Planner'], ['/bookings', 'My Bookings'],
    ['/favourites', 'Favourites'], ['/safety', 'Safety'], ['/account', 'My Account'],
  ],
  business: [
    ['/business', 'Dashboard'], ['/business/listings', 'My Listings'],
    ['/business/bookings', 'Bookings Received'], ['/business/kyc', 'KYC'], ['/account', 'My Account'],
  ],
  admin: [
    ['/admin', 'Analytics'], ['/admin/approvals', 'Approvals'], ['/admin/districts', 'Districts'],
    ['/admin/trips', 'Curated Trips'], ['/admin/bookings', 'All Bookings'], ['/account', 'My Account'],
  ],
};

function HeaderControls() {
  const { theme, toggleTheme, lang, setLang, t } = usePreferences();
  return (
    <div className="header-controls">
      <div className="lang-toggle" role="group" aria-label={t('Language')}>
        <Languages size={16} aria-hidden="true" />
        <button type="button" className={lang === 'en' ? 'active' : ''} aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
        <button type="button" className={lang === 'kn' ? 'active' : ''} aria-pressed={lang === 'kn'} onClick={() => setLang('kn')}>ಕನ್ನಡ</button>
      </div>
      <button type="button" className="btn ghost theme-toggle" onClick={toggleTheme}
        aria-label={theme === 'dark' ? t('Light mode') : t('Dark mode')} aria-pressed={theme === 'dark'}>
        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        <span>{theme === 'dark' ? t('Light') : t('Dark')}</span>
      </button>
    </div>
  );
}

function Layout({ children }) {
  const { session, logout, toast, notify, loading, loadError, retryLoad, districts } = usePortal();
  const { t } = usePreferences();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="shell">
      <header className="topbar">
        <Link className="brand" to={session ? ROLE_HOME[session.role] : '/login'}>
          <span className="brand-mark" aria-hidden="true">🌴</span>
          <span>Karnataka Tourism Portal<small>Smart Local Tourism Business Portal</small></span>
        </Link>
        <HeaderControls />
        {session && (
          <>
            <button className="menu-btn" aria-label={menuOpen ? t('Close menu') : t('Open menu')} aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
            <nav className={`nav ${menuOpen ? 'open' : ''}`} aria-label={t('Portal navigation')}>
              {NAV[session.role].map(([to, label]) => (
                <NavLink key={to} to={to} end={to === ROLE_HOME[session.role]} onClick={() => setMenuOpen(false)}
                  className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>{t(label)}</NavLink>
              ))}
            </nav>
            <NotificationCentre />
            <div className="session-box">
              <span>{session.name}<small>{t(ROLE_LABEL[session.role])} · {session.email}</small></span>
              <button className="btn ghost" onClick={async () => { await logout(); notify(t('Logged out. See you soon!')); navigate('/login'); }}>
                <LogOut size={16} /> {t('Logout')}
              </button>
            </div>
          </>
        )}
      </header>
      {loading && districts.length === 0 ? (
        <main className="page narrow"><section className="panel center" role="status">
          <h1>🧭 {t('Loading Karnataka Tourism Portal…')}</h1>
          <p className="muted">{t('Connecting to the backend database.')}</p>
        </section></main>
      ) : loadError && districts.length === 0 ? (
        <main className="page narrow"><section className="panel center" role="alert">
          <h1>⚠️ {t('Backend server is not reachable')}</h1>
          <p>{loadError}</p>
          <p className="muted">{t('Start the backend with npm start (or double-click START-PORTAL.bat in the project folder), wait for the ready message, then retry.')}</p>
          <button type="button" className="btn primary" onClick={retryLoad}>{t('Retry connection')}</button>
        </section></main>
      ) : children}
      <footer className="footer">
        <p><strong>Smart Local Tourism Business Portal – Karnataka</strong> · Think Smart and Trip Smart · SDGs 8, 11 &amp; 15</p>
        <p>{t('Explore Every District. Discover Every Hidden Gem. Experience Karnataka.')}</p>
        <p className="muted">{t('Team')}: Kushal Gowda T S (1RN25CD079) · P Jeevith Sai (1RN25CD100) · Pruthvi Raj V (1RN25CD108) · Jeevan G P (1RN26CD800-T) · {t('Guide')}: Manujanth J P, {t('Assistant Professor')}, RNS Institute of Technology, CSE (Data Science)</p>
        <p className="muted">{t('Demo project: data is stored in the backend SQLite database and payments are simulated.')}</p>
      </footer>
      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
      <GuideAgent />
    </div>
  );
}

function LoginGateway() {
  const { session } = usePortal();
  const { t } = usePreferences();
  if (session) return <Navigate to={ROLE_HOME[session.role]} replace />;
  return (
    <main className="page">
      <section className="hero login-hero">
        <p className="eyebrow light">Think Smart and Trip Smart</p>
        <h1>Smart Local Tourism Business Portal – Karnataka</h1>
        <p className="hero-sub">{t('Explore Every District. Discover Every Hidden Gem. Experience Karnataka.')}</p>
        <p className="hero-sub">{t('Promoting local tourism, homestays, guides and cultural businesses — with booking facilities.')}</p>
      </section>
      <div className="grid three">
        {Object.entries(DEMO).map(([role, d]) => (
          <article key={role} className="card"><div className="card-body">
            <h2>{role === 'user' ? '🧳' : role === 'business' ? '🏪' : '🛠️'} {t(d.title)}</h2>
            <p>{t(d.blurb)}</p>
            <p className="demo-creds">{t('Demo')}: <code>{d.email}</code><br />{t('Password')}: <code>{d.password}</code></p>
            <Link className="btn primary full" to={`/login/${role}`}>{t('Sign in as')} {t(ROLE_LABEL[role])}</Link>
          </div></article>
        ))}
      </div>
      <div className="row gap wrap center-row">
        <Link className="btn secondary" to="/register/user">{t('Create a Tourist account')}</Link>
        <Link className="btn secondary" to="/register/business">{t('Register your Business')}</Link>
      </div>
      <p className="muted center">{t('Nothing inside the portal is shown until you sign in. The Guide Agent (bottom-right) can help you choose where to go.')}</p>
      <p className="muted center small">{t('Secure backend: accounts, bookings and listings are stored in the server SQLite database; passwords are salted scrypt hashes.')}</p>
    </main>
  );
}

function LoginPage() {
  const { role } = useParams();
  const { login, session, notify } = usePortal();
  const { t } = usePreferences();
  const navigate = useNavigate();
  const demo = DEMO[role];
  const [email, setEmail] = useState(demo?.email || '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lockSeconds, setLockSeconds] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!lockSeconds) return undefined;
    const timer = setInterval(() => setLockSeconds((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(timer);
  }, [lockSeconds > 0]);
  if (!demo) return <main className="page"><Empty title={t('Login portal not found')} text={t('Choose Tourist, Business or Admin login.')} /><Link className="btn primary" to="/login">{t('Back to login')}</Link></main>;
  if (session) return <Navigate to={ROLE_HOME[session.role]} replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) { setError(t('Please enter both email and password.')); return; }
    setBusy(true); setError('');
    try {
      const res = await login(email, password, role, remember);
      if (!res.ok) {
        setError(res.error);
        if (res.lockedSeconds) setLockSeconds(res.lockedSeconds);
        return;
      }
      notify(`${t('Welcome')}, ${res.user.name}!`);
      navigate(ROLE_HOME[res.user.role]);
    } finally { setBusy(false); }
  };

  return (
    <main className="page narrow">
      <form className="panel login-card" onSubmit={submit} noValidate>
        <h1>{t(demo.title)}</h1>
        <p className="muted">{t(demo.blurb)}</p>
        <Field label={t('Email')}><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label={t('Password')}><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        <label className="radio"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> {t('Remember me for 7 days')} <span className="muted">({t('otherwise this session lasts 1 day')})</span></label>
        {lockSeconds > 0 && <div className="alert error" role="alert">🔒 {t('Too many failed attempts. Try again in')} {lockSeconds} {t('seconds')}.</div>}
        {error && lockSeconds === 0 && <div className="alert error" role="alert">{error}</div>}
        <button className="btn primary full" type="submit" disabled={busy || lockSeconds > 0}>{busy ? t('Checking securely…') : lockSeconds > 0 ? `${t('Locked')} (${lockSeconds}s)` : t('Sign in')}</button>
        <button className="btn secondary full" type="button" onClick={() => { setEmail(demo.email); setPassword(demo.password); setError(''); }}>
          {t('Fill demo credentials')}
        </button>
        <p className="demo-creds center">{t('Demo login')}: <code>{demo.email}</code> / <code>{demo.password}</code></p>
        {role !== 'admin' && <p className="center">{t('New here?')} <Link to={`/register/${role}`}>{t('Create an account')}</Link></p>}
        <p className="muted center small">🔐 {t('Passwords are verified on the server against salted scrypt hashes — never stored in plain text.')}</p>
        <p className="center"><Link to="/login">{t('← Choose a different portal')}</Link></p>
      </form>
    </main>
  );
}

function PasswordStrength({ password }) {
  const { t } = usePreferences();
  const policy = passwordPolicy(password || '');
  if (!password) return <small className="muted">{t('At least 8 characters, with a letter and a number.')}</small>;
  return (
    <div className="password-strength" aria-live="polite">
      <div className="strength-bar" role="progressbar" aria-valuemin="0" aria-valuemax="4" aria-valuenow={policy.score} aria-label={t('Password strength')}>
        <span style={{ width: `${policy.score * 25}%` }} className={`strength-${policy.score}`} />
      </div>
      <small>{t('Password strength')}: <strong>{t(policy.label)}</strong>{policy.errors.length ? ` — ${policy.errors.join(' ')}` : ''}</small>
    </div>
  );
}

function RegisterPage() {
  const { role } = useParams();
  const portal = usePortal();
  const { t } = usePreferences();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '', businessName: '', businessType: 'Homestay', district: 'Kodagu' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!['user', 'business'].includes(role)) {
    return <main className="page"><Empty title={t('Registration not available')} text={t('Tourist and Business accounts can register. Admin accounts are created by the portal team only.')} /><Link className="btn primary" to="/login">{t('Back to login')}</Link></main>;
  }
  if (portal.session) return <Navigate to={ROLE_HOME[portal.session.role]} replace />;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await portal.register({ ...form, role });
      if (!res.ok) { setError(res.error); return; }
      portal.notify(`${t('Welcome')}, ${res.user.name}!`);
      navigate(ROLE_HOME[res.user.role]);
    } finally { setBusy(false); }
  };
  return (
    <main className="page narrow">
      <form className="panel login-card" onSubmit={submit} noValidate>
        <h1>{role === 'business' ? t('Register your Business') : t('Create a Tourist account')}</h1>
        <p className="muted">{role === 'business'
          ? t('List your homestay, guide service or cultural business and receive bookings.')
          : t('Explore Districts, book local businesses and plan smarter trips.')}</p>
        <Field label={t('Your name')}><input autoComplete="name" value={form.name} onChange={(e) => set('name', e.target.value)} required /></Field>
        <Field label={t('Email')}><input type="email" autoComplete="email" value={form.email} onChange={(e) => set('email', e.target.value)} required /></Field>
        {role === 'business' && (<>
          <Field label={t('Business name')}><input autoComplete="organization" value={form.businessName} onChange={(e) => set('businessName', e.target.value)} required /></Field>
          <div className="grid two">
            <Field label={t('Business type')}>
              <select value={form.businessType} onChange={(e) => set('businessType', e.target.value)}>
                <option value="Homestay">{t('Homestay')}</option><option value="Guide">{t('Guide')}</option><option value="Cultural Business">{t('Cultural Business')}</option>
              </select>
            </Field>
            <Field label={t('District')}>
              <select value={form.district} onChange={(e) => set('district', e.target.value)}>
                {portal.districts.map((d) => <option key={d.id}>{d.name}</option>)}
              </select>
            </Field>
          </div>
        </>)}
        <Field label={t('Password')}>
          <input type="password" autoComplete="new-password" value={form.password} onChange={(e) => set('password', e.target.value)} required />
        </Field>
        <PasswordStrength password={form.password} />
        <Field label={t('Confirm password')}><input type="password" autoComplete="new-password" value={form.confirmPassword} onChange={(e) => set('confirmPassword', e.target.value)} required /></Field>
        {error && <div className="alert error" role="alert">{error}</div>}
        <button className="btn primary full" type="submit" disabled={busy}>{busy ? t('Creating account securely…') : t('Create account')}</button>
        <p className="muted center small">🔐 {t('Your account is stored in the backend SQLite database. Your password is saved only as a salted scrypt hash on the server.')}</p>
        <p className="center">{t('Already have an account?')} <Link to={`/login/${role}`}>{t('Sign in')}</Link></p>
      </form>
    </main>
  );
}

function AccountPage() {
  const portal = usePortal();
  const { t } = usePreferences();
  const navigate = useNavigate();
  const session = portal.session;
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  if (!session) return <Navigate to="/login" replace />;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const change = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      const res = await portal.changePassword(form.current, form.next, form.confirm);
      if (!res.ok) { setError(res.error); return; }
      setForm({ current: '', next: '', confirm: '' });
      setMessage(t('Password changed successfully.'));
      portal.notify(t('Password changed successfully.'));
    } finally { setBusy(false); }
  };
  const remove = async (e) => {
    e.preventDefault();
    if (!window.confirm(t('Delete your account permanently? This cannot be undone.'))) return;
    setBusy(true); setError('');
    try {
      const res = await portal.deleteAccount(deletePassword);
      if (!res.ok) { setError(res.error); return; }
      portal.notify(t('Your account has been deleted.'));
      navigate('/login');
    } finally { setBusy(false); }
  };

  return (
    <main className="page narrow">
      <h1>{t('My Account')}</h1>
      <section className="panel">
        <h2>{t('Profile')}</h2>
        <p><strong>{session.name}</strong>{session.businessName ? ` · ${session.businessName}` : ''}</p>
        <p className="muted">{session.email} · {t(ROLE_LABEL[session.role])}{session.district ? ` · ${session.district}` : ''}{session.isDemo ? ` · ${t('Demo account')}` : ''}</p>
        <p className="muted small">
          {t('Session expires')}: {new Date(session.expiresAt).toLocaleString()}
          {session.remember ? ` (${t('remember-me, 7 days')})` : ` (${t('1-day session')})`}
        </p>
        <p className="muted small">🔔 {portal.unreadCount} {t('unread notification(s) — tap the bell in the header.')}</p>
      </section>

      <section className="panel">
        <h2>🔐 {t('Change password')}</h2>
        {session.isDemo ? (
          <p className="muted">{t('Demo account passwords cannot be changed — they always reset to the published demo password so everyone can sign in. Register your own account to set a personal password.')}</p>
        ) : (
          <form onSubmit={change} noValidate>
            <Field label={t('Current password')}><input type="password" autoComplete="current-password" value={form.current} onChange={(e) => set('current', e.target.value)} required /></Field>
            <Field label={t('New password')}><input type="password" autoComplete="new-password" value={form.next} onChange={(e) => set('next', e.target.value)} required /></Field>
            <PasswordStrength password={form.next} />
            <Field label={t('Confirm new password')}><input type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => set('confirm', e.target.value)} required /></Field>
            <button className="btn primary" type="submit" disabled={busy}>{busy ? t('Updating securely…') : t('Change password')}</button>
          </form>
        )}
        {message && <div className="success" role="status">{message}</div>}
        {error && <div className="alert error" role="alert">{error}</div>}
        <p className="muted small">{t('Security note: accounts and data are stored in the backend SQLite database. Passwords use salted scrypt hashes, sessions use HttpOnly cookies with expiry, and login locks for 60 seconds after 5 failed attempts. For production hosting, serve over HTTPS with a hosted database.')}</p>
      </section>

      {!session.isDemo && (
        <section className="panel">
          <h2>{t('Delete account')}</h2>
          <p className="muted">{t('Enter your password to permanently delete this account from the database.')}</p>
          <form onSubmit={remove}>
            <Field label={t('Password')}><input type="password" autoComplete="current-password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} required /></Field>
            <button className="btn danger" type="submit" disabled={busy}>{t('Delete my account')}</button>
          </form>
        </section>
      )}
    </main>
  );
}

function NotFound() {
  const { session } = usePortal();
  const { t } = usePreferences();
  return (
    <main className="page">
      <Empty title={t('404 — Page not found')} text={t('The page you are looking for does not exist in this portal.')} />
      <Link className="btn primary" to={session ? ROLE_HOME[session.role] : '/login'}>{session ? t('Go to dashboard') : t('Go to login')}</Link>
    </main>
  );
}

export default function App() {
  return (
    <PortalProvider>
      <PreferenceProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<LoginGateway />} />
          <Route path="/login/:role" element={<LoginPage />} />
          <Route path="/register/:role" element={<RegisterPage />} />
          <Route path="/account" element={<Guard roles={['user', 'business', 'admin']}><AccountPage /></Guard>} />

          <Route path="/home" element={<Guard roles={['user']}><Home /></Guard>} />
          <Route path="/districts" element={<Guard roles={['user']}><Districts /></Guard>} />
          <Route path="/districts/:id" element={<Guard roles={['user']}><DistrictDetail /></Guard>} />
          <Route path="/explore" element={<Guard roles={['user']}><Explore /></Guard>} />
          <Route path="/listing/:id" element={<Guard roles={['user']}><ListingDetail /></Guard>} />
          <Route path="/bookings" element={<Guard roles={['user']}><MyBookings /></Guard>} />
          <Route path="/favourites" element={<Guard roles={['user']}><Favourites /></Guard>} />
          <Route path="/planner" element={<Guard roles={['user']}><Planner /></Guard>} />
          <Route path="/trips" element={<Guard roles={['user']}><Trips /></Guard>} />
          <Route path="/safety" element={<Guard roles={['user']}><Safety /></Guard>} />

          <Route path="/business" element={<Guard roles={['business']}><BusinessHome /></Guard>} />
          <Route path="/business/listings" element={<Guard roles={['business']}><BusinessListings /></Guard>} />
          <Route path="/business/listings/new" element={<Guard roles={['business']}><ListingForm /></Guard>} />
          <Route path="/business/listings/:id/edit" element={<Guard roles={['business']}><ListingForm /></Guard>} />
          <Route path="/business/bookings" element={<Guard roles={['business']}><BusinessBookings /></Guard>} />
          <Route path="/business/kyc" element={<Guard roles={['business']}><BusinessKyc /></Guard>} />

          <Route path="/admin" element={<Guard roles={['admin']}><AdminHome /></Guard>} />
          <Route path="/admin/approvals" element={<Guard roles={['admin']}><AdminApprovals /></Guard>} />
          <Route path="/admin/districts" element={<Guard roles={['admin']}><AdminDistricts /></Guard>} />
          <Route path="/admin/trips" element={<Guard roles={['admin']}><AdminTrips /></Guard>} />
          <Route path="/admin/bookings" element={<Guard roles={['admin']}><AdminBookings /></Guard>} />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Layout>
      </PreferenceProvider>
    </PortalProvider>
  );
}
