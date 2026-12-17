import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BarChart3, Building2, CalendarCheck, IndianRupee, ListPlus, ShieldCheck } from 'lucide-react';
import { inr, isValidAadhaar, isValidPan, maskAadhaar, maskPan } from './logic.js';
import { usePortal } from './store.js';
import { Empty, Field, TYPE_LABEL } from './components.jsx';
import { bookingWhen } from './views.jsx';
import { usePreferences } from './preferences.jsx';

const Stat = ({ icon, label, value }) => (
  <div className="stat-card"><span className="stat-icon">{icon}</span><div><strong>{value}</strong><span>{label}</span></div></div>
);

function BookingTable({ bookings, showCustomer = true, onStatus }) {
  const { t } = usePreferences();
  if (bookings.length === 0) return <Empty title={t('No bookings yet')} text={t('Bookings will appear here as tourists book.')} />;
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>{t('Booking ID')}</th><th>{t('Listing')}</th>{showCustomer && <th>{t('Customer')}</th>}<th>{t('When')}</th><th>{t('Total')}</th><th>{t('Status')}</th>{onStatus && <th>{t('Update status')}</th>}</tr></thead>
      <tbody>{bookings.map((b) => (
        <tr key={b.id}>
          <td>{b.id}</td><td>{b.listingName}<br /><small className="muted">{t(TYPE_LABEL[b.type])} · {b.district}</small></td>
          {showCustomer && <td>{b.customerName}<br /><small className="muted">{b.customer}</small></td>}
          <td>{bookingWhen(b)}</td><td>{inr(b.total)}</td>
          <td><span className={`status ${b.status}`}>{t(b.status)}</span></td>
          {onStatus && <td>
            <label className="sr-only" htmlFor={`status-${b.id}`}>Update status for {b.id}</label>
            <select id={`status-${b.id}`} value={b.status} disabled={['completed', 'cancelled'].includes(b.status)}
              onChange={(e) => onStatus(b.id, e.target.value)}>
              <option value="pending">{t('pending')}</option><option value="confirmed">{t('confirmed')}</option>
              <option value="completed">{t('completed')}</option><option value="cancelled">{t('cancelled')}</option>
            </select>
          </td>}
        </tr>
      ))}</tbody>
    </table></div>
  );
}

// ---------------- Business portal ----------------

export function BusinessHome() {
  const { session, listings, bookings, kyc } = usePortal();
  const { t } = usePreferences();
  const mine = listings.filter((l) => l.owner === session.email);
  const myBookings = bookings.filter((b) => b.owner === session.email);
  const earnings = myBookings.filter((b) => ['confirmed', 'completed'].includes(b.status)).reduce((s, b) => s + b.total, 0);
  const myKyc = kyc.find((k) => k.email === session.email);
  return (
    <main className="page">
      <h1>{t('Business Dashboard')}</h1>
      <p className="muted">{t('Welcome')}, {session.businessName || session.name}. {t('Manage listings, see bookings and track earnings.')}</p>
      <div className="grid stats">
        <Stat icon={<Building2 />} label={t('Your listings')} value={mine.length} />
        <Stat icon={<CalendarCheck />} label={t('Bookings received')} value={myBookings.length} />
        <Stat icon={<IndianRupee />} label={t('Earnings (confirmed + completed)')} value={inr(earnings)} />
        <Stat icon={<ShieldCheck />} label={t('KYC status')} value={myKyc ? t(myKyc.status) : t('not submitted')} />
      </div>
      <div className="row gap wrap">
        <Link className="btn primary" to="/business/listings/new"><ListPlus size={16} /> {t('Add a listing')}</Link>
        <Link className="btn secondary" to="/business/listings">{t('Manage listings')}</Link>
        <Link className="btn secondary" to="/business/bookings">{t('Bookings received')}</Link>
        <Link className="btn secondary" to="/business/kyc">{t('KYC onboarding')}</Link>
      </div>
      <h2>{t('Recent bookings for your listings')}</h2>
      <BookingTable bookings={myBookings.slice(0, 5)} />
    </main>
  );
}

export function BusinessListings() {
  const { session, listings, deleteListing, notify } = usePortal();
  const { t } = usePreferences();
  const mine = listings.filter((l) => l.owner === session.email);
  return (
    <main className="page">
      <div className="row between"><h1>{t('Your listings')}</h1><Link className="btn primary" to="/business/listings/new">{t('+ Add listing')}</Link></div>
      {mine.length === 0 ? <Empty title={t('No listings yet')} text={t('Add your homestay, guide service or cultural business to start receiving bookings.')} />
        : <div className="stack">{mine.map((l) => (
          <article key={l.id} className="panel booking">
            <div className="row between wrap"><h3>{l.emoji} {l.name}</h3><span className={`status ${l.status}`}>{t(l.status)}</span></div>
            <p className="muted">{t(TYPE_LABEL[l.type])} · {l.district} · {inr(l.price)} {l.unit} · ★ {l.rating}</p>
            <p>{l.description}</p>
            {l.status === 'pending' && <p className="muted">{t('Waiting for admin approval — tourists will see it once approved.')}</p>}
            <div className="row gap">
              <Link className="btn secondary" to={`/business/listings/${l.id}/edit`}>{t('Edit')}</Link>
              <button className="btn danger" onClick={async () => { if (window.confirm(`Delete "${l.name}"?`)) { try { await deleteListing(l.id); notify(t('Listing deleted')); } catch (err) { notify(err.message); } } }}>{t('Delete')}</button>
            </div>
          </article>
        ))}</div>}
    </main>
  );
}

export function ListingForm() {
  const { id } = useParams();
  const portal = usePortal();
  const { t } = usePreferences();
  const navigate = useNavigate();
  const existing = id ? portal.listings.find((l) => l.id === id && l.owner === portal.session.email) : null;
  const [form, setForm] = useState(existing || { name: '', type: 'homestay', district: 'Kodagu', price: 1500, unit: 'per night', capacity: 6, phone: '', description: '', featuresText: '', lat: '', lng: '' });
  const [errors, setErrors] = useState([]);
  if (id && !existing) return <main className="page"><Empty title={t('Listing not found')} text={t('You can only edit your own listings.')} /></main>;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const unitFor = { homestay: 'per night', guide: 'per day', cultural: 'per person' };

  const submit = async (e) => {
    e.preventDefault();
    const errs = [];
    if (form.name.trim().length < 3) errs.push('Listing name must be at least 3 characters.');
    if (!(Number(form.price) > 0)) errs.push('Price must be more than ₹0.');
    if (!(Number(form.capacity) >= 1)) errs.push('Capacity must be at least 1.');
    if (!/^[6-9][0-9]{9}$/.test(String(form.phone).trim())) errs.push('Enter a valid 10-digit Indian mobile number for WhatsApp contact.');
    if (form.description.trim().length < 20) errs.push('Description should be at least 20 characters so tourists know what to expect.');
    const hasLat = String(form.lat ?? '').trim() !== '', hasLng = String(form.lng ?? '').trim() !== '';
    if (hasLat !== hasLng) errs.push('Enter both latitude and longitude, or leave both blank to use the district map location.');
    if (hasLat && !(Number(form.lat) >= -90 && Number(form.lat) <= 90)) errs.push('Latitude must be between -90 and 90.');
    if (hasLng && !(Number(form.lng) >= -180 && Number(form.lng) <= 180)) errs.push('Longitude must be between -180 and 180.');
    setErrors(errs);
    if (errs.length) return;
    const data = {
      name: form.name.trim(), type: form.type, district: form.district,
      price: Number(form.price), unit: unitFor[form.type], capacity: Number(form.capacity),
      phone: String(form.phone).trim(), description: form.description.trim(),
      features: String(form.featuresText ?? (form.features || []).join(', ')).split(',').map((s) => s.trim()).filter(Boolean),
      emoji: form.emoji || '📍',
      ...(String(form.lat ?? '').trim() !== '' ? { lat: Number(form.lat), lng: Number(form.lng) } : {}),
    };
    try {
      await portal.saveListing(data, existing?.id);
      portal.notify(existing ? t('Listing updated') : t('Listing submitted for admin approval'));
      navigate('/business/listings');
    } catch (err) { setErrors([err.message]); }
  };

  return (
    <main className="page narrow">
      <h1>{existing ? t('Edit listing') : t('Add a listing')}</h1>
      <p className="muted">{t('New listings go to the admin for approval, then appear in the tourist directory.')}</p>
      <form className="panel" onSubmit={submit} noValidate>
        <Field label={t('Listing name')}><input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder={t('e.g. Kodagu Mist Homestay')} required /></Field>
        <div className="grid two">
          <Field label={t('Type')}><select value={form.type} onChange={(e) => set('type', e.target.value)}><option value="homestay">{t('Homestay')}</option><option value="guide">{t('Guide')}</option><option value="cultural">{t('Cultural Business')}</option></select></Field>
          <Field label={t('District')}><select value={form.district} onChange={(e) => set('district', e.target.value)}>{portal.districts.map((d) => <option key={d.id}>{d.name}</option>)}</select></Field>
          <Field label={`${t('Price')} (₹ ${t(unitFor[form.type])})`}><input type="number" min="1" value={form.price} onChange={(e) => set('price', e.target.value)} required /></Field>
          <Field label={t('Capacity (max guests/persons)')}><input type="number" min="1" max="100" value={form.capacity} onChange={(e) => set('capacity', e.target.value)} required /></Field>
        </div>
        <Field label={t('WhatsApp mobile number')}><input inputMode="numeric" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder={t('10-digit mobile number')} required /></Field>
        <Field label={t('Description')}><textarea rows="4" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder={t('What makes your place or experience special?')} required /></Field>
        <Field label={t('Features (comma separated)')}><input value={form.featuresText ?? (form.features || []).join(', ')} onChange={(e) => set('featuresText', e.target.value)} placeholder={t('Home food, Wi-Fi, Parking')} /></Field>
        <div className="grid two">
          <Field label={t('Map latitude (optional)')} hint={t('Leave blank to use the district map location.')}><input inputMode="decimal" value={form.lat ?? ''} onChange={(e) => set('lat', e.target.value)} placeholder="12.4244" /></Field>
          <Field label={t('Map longitude (optional)')}><input inputMode="decimal" value={form.lng ?? ''} onChange={(e) => set('lng', e.target.value)} placeholder="75.7382" /></Field>
        </div>
        {errors.length > 0 && <div className="alert error" role="alert">{errors.map((e) => <p key={e}>{e}</p>)}</div>}
        <button className="btn primary full" type="submit">{existing ? t('Save changes') : t('Submit listing for approval')}</button>
      </form>
    </main>
  );
}

export function BusinessBookings() {
  const { session, bookings, setBookingStatus, notify } = usePortal();
  const { t } = usePreferences();
  const mine = bookings.filter((b) => b.owner === session.email);
  return (
    <main className="page">
      <h1>{t('Bookings received')}</h1>
      <p className="muted">{t("Update a booking's status as you serve your guests.")}</p>
      <BookingTable bookings={mine} onStatus={async (id, status) => { const err = await setBookingStatus(id, status); notify(err || `Booking ${id} marked ${status}`); }} />
    </main>
  );
}

export function BusinessKyc() {
  const { session, kyc, submitKyc, notify, districts } = usePortal();
  const { t } = usePreferences();
  const mine = kyc.find((k) => k.email === session.email);
  const [form, setForm] = useState({ businessName: session.businessName || '', ownerName: session.name || '', businessType: 'Homestay', district: 'Kodagu', pan: '', aadhaar: '', address: '' });
  const [errors, setErrors] = useState([]);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    const errs = [];
    if (form.businessName.trim().length < 3) errs.push('Business name is required.');
    if (form.ownerName.trim().length < 3) errs.push('Owner name is required.');
    if (!isValidPan(form.pan)) errs.push('PAN must be in the format ABCDE1234F (demo validation).');
    if (!isValidAadhaar(form.aadhaar)) errs.push('Aadhaar must be 12 digits (demo validation).');
    if (form.address.trim().length < 10) errs.push('Please enter your full business address.');
    setErrors(errs);
    if (errs.length) return;
    // Only masked forms are stored — never the full PAN/Aadhaar.
    try {
      await submitKyc({ businessName: form.businessName.trim(), ownerName: form.ownerName.trim(), businessType: form.businessType, district: form.district, panMasked: maskPan(form.pan), aadhaarMasked: maskAadhaar(form.aadhaar) });
      setForm((f) => ({ ...f, pan: '', aadhaar: '' }));
      notify(t('KYC submitted for admin review (masked demo format)'));
    } catch (err) { setErrors([err.message]); }
  };

  return (
    <main className="page narrow">
      <h1>{t('KYC Onboarding')}</h1>
      <p className="muted">{t('Demo only: PAN/Aadhaar formats are validated, but only masked values are stored (e.g. XXXXX1234X, XXXX XXXX 9012). Never enter real ID numbers in a demo.')}</p>
      {mine && <div className="panel"><h2>{t('Current KYC status')}: <span className={`status ${mine.status}`}>{t(mine.status)}</span></h2>
        <p>{mine.businessName} · {mine.businessType} · {mine.district}</p>
        <p className="muted">PAN {mine.panMasked} · Aadhaar {mine.aadhaarMasked} · {t('Submitted')} {mine.submittedAt}</p></div>}
      <form className="panel" onSubmit={submit} noValidate>
        <Field label={t('Business name')}><input value={form.businessName} onChange={(e) => set('businessName', e.target.value)} required /></Field>
        <Field label={t('Owner name')}><input value={form.ownerName} onChange={(e) => set('ownerName', e.target.value)} required /></Field>
        <div className="grid two">
          <Field label={t('Business type')}><select value={form.businessType} onChange={(e) => set('businessType', e.target.value)}><option value="Homestay">{t('Homestay')}</option><option value="Guide Service">{t('Guide Service')}</option><option value="Cultural Business">{t('Cultural Business')}</option><option value="Homestay & Experiences">{t('Homestay & Experiences')}</option></select></Field>
          <Field label={t('District')}><select value={form.district} onChange={(e) => set('district', e.target.value)}>{districts.map((d) => <option key={d.id}>{d.name}</option>)}</select></Field>
          <Field label={t('PAN (demo format ABCDE1234F)')}><input value={form.pan} onChange={(e) => set('pan', e.target.value.toUpperCase())} placeholder="ABCDE1234F" required /></Field>
          <Field label={t('Aadhaar (12 digits, demo only)')}><input inputMode="numeric" value={form.aadhaar} onChange={(e) => set('aadhaar', e.target.value)} placeholder="1234 5678 9012" required /></Field>
        </div>
        <Field label={t('Business address')}><textarea rows="3" value={form.address} onChange={(e) => set('address', e.target.value)} required /></Field>
        {errors.length > 0 && <div className="alert error" role="alert">{errors.map((e) => <p key={e}>{e}</p>)}</div>}
        <button className="btn primary full" type="submit">{t('Submit KYC for admin review')}</button>
      </form>
    </main>
  );
}

// ---------------- Admin portal ----------------

export function AdminHome() {
  const { districts, listings, bookings, kyc, trips } = usePortal();
  const { t } = usePreferences();
  const revenue = bookings.filter((b) => ['confirmed', 'completed'].includes(b.status)).reduce((s, b) => s + b.total, 0);
  const byType = ['homestay', 'guide', 'cultural'].map((t) => ({ label: TYPE_LABEL[t], value: listings.filter((l) => l.type === t).length }));
  const byDistrict = useMemo(() => {
    const counts = {};
    bookings.forEach((b) => { counts[b.district] = (counts[b.district] || 0) + 1; });
    return Object.entries(counts).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 6);
  }, [bookings]);
  const max = Math.max(1, ...byType.map((x) => x.value), ...byDistrict.map((x) => x.value));
  const Bars = ({ title, rows }) => (
    <section className="panel"><h2>{t(title)}</h2>
      {rows.length === 0 ? <p className="muted">{t('No data yet.')}</p> : rows.map((r) => (
        <div key={r.label} className="bar-row"><span>{t(r.label)}</span><div className="bar"><div style={{ width: `${(r.value / max) * 100}%` }} /></div><strong>{r.value}</strong></div>
      ))}
    </section>
  );
  return (
    <main className="page">
      <h1><BarChart3 size={26} /> {t('Admin Analytics')}</h1>
      <div className="grid stats">
        <Stat icon="🗺️" label={t('Districts')} value={t('All Districts')} />
        <Stat icon="🏡" label={t('Listings (approved / total)')} value={`${listings.filter((l) => l.status === 'approved').length} / ${listings.length}`} />
        <Stat icon="🎟️" label={t('Bookings')} value={bookings.length} />
        <Stat icon="💰" label={t('Booking revenue estimate')} value={inr(revenue)} />
        <Stat icon="🧳" label={t('Curated trips published')} value={trips.filter((t) => t.published).length} />
        <Stat icon="🪪" label={t('KYC pending')} value={kyc.filter((k) => k.status === 'pending').length} />
      </div>
      <div className="grid two">
        <Bars title="Listings by type" rows={byType} />
        <Bars title="Bookings by district (top 6)" rows={byDistrict} />
      </div>
      <div className="row gap wrap">
        <Link className="btn primary" to="/admin/approvals">{t('Review approvals')}</Link>
        <Link className="btn secondary" to="/admin/districts">{t('Manage districts')}</Link>
        <Link className="btn secondary" to="/admin/trips">{t('Curated trips')}</Link>
        <Link className="btn secondary" to="/admin/bookings">{t('All bookings')}</Link>
      </div>
    </main>
  );
}

export function AdminApprovals() {
  const { kyc, listings, setKycStatus, setListingStatus, notify } = usePortal();
  const { t } = usePreferences();
  const pendingKyc = kyc.filter((k) => k.status === 'pending');
  const pendingListings = listings.filter((l) => l.status === 'pending');
  return (
    <main className="page">
      <h1>{t('Approvals')}</h1>
      <h2>{t('Business KYC')} ({pendingKyc.length} {t('pending')})</h2>
      {pendingKyc.length === 0 ? <Empty title={t('No pending KYC')} text={t('New business KYC submissions will appear here.')} />
        : <div className="stack">{pendingKyc.map((k) => (
          <article key={k.id} className="panel booking">
            <div className="row between wrap"><h3>{k.businessName}</h3><span className={`status ${k.status}`}>{t(k.status)}</span></div>
            <p className="muted">{k.ownerName} · {k.email} · {k.businessType} · {k.district}</p>
            <p>PAN {k.panMasked} · Aadhaar {k.aadhaarMasked} · {t('Submitted')} {k.submittedAt}</p>
            <div className="row gap">
              <button className="btn primary" onClick={async () => { try { await setKycStatus(k.id, 'approved'); notify(`${k.businessName} KYC approved`); } catch (err) { notify(err.message); } }}>{t('Approve KYC')}</button>
              <button className="btn danger" onClick={async () => { try { await setKycStatus(k.id, 'rejected'); notify(`${k.businessName} KYC rejected`); } catch (err) { notify(err.message); } }}>{t('Reject')}</button>
            </div>
          </article>
        ))}</div>}
      <h2>{t('Listings')} ({pendingListings.length} {t('pending')})</h2>
      {pendingListings.length === 0 ? <Empty title={t('No pending listings')} text={t('New business listings will appear here for approval.')} />
        : <div className="stack">{pendingListings.map((l) => (
          <article key={l.id} className="panel booking">
            <div className="row between wrap"><h3>{l.emoji} {l.name}</h3><span className={`status ${l.status}`}>{l.status}</span></div>
            <p className="muted">{t(TYPE_LABEL[l.type])} · {l.district} · {inr(l.price)} {l.unit} · {t('Owner')} {l.owner}</p>
            <p>{l.description}</p>
            <div className="row gap">
              <button className="btn primary" onClick={async () => { try { await setListingStatus(l.id, 'approved'); notify(`${l.name} approved and now visible to tourists`); } catch (err) { notify(err.message); } }}>{t('Approve & publish')}</button>
              <button className="btn danger" onClick={async () => { try { await setListingStatus(l.id, 'rejected'); notify(`${l.name} rejected`); } catch (err) { notify(err.message); } }}>{t('Reject')}</button>
            </div>
          </article>
        ))}</div>}
      <h2>{t('All KYC records')}</h2>
      <div className="table-wrap"><table><thead><tr><th>{t('Business')}</th><th>{t('Owner')}</th><th>{t('District')}</th><th>{t('PAN (masked)')}</th><th>{t('Aadhaar (masked)')}</th><th>{t('Status')}</th></tr></thead>
        <tbody>{kyc.map((k) => <tr key={k.id}><td>{k.businessName}</td><td>{k.ownerName}</td><td>{k.district}</td><td>{k.panMasked}</td><td>{k.aadhaarMasked}</td><td><span className={`status ${k.status}`}>{t(k.status)}</span></td></tr>)}</tbody></table></div>
    </main>
  );
}

export function AdminDistricts() {
  const { districts, saveDistrict, notify } = usePortal();
  const { t } = usePreferences();
  const [editing, setEditing] = useState(null);
  const blank = { name: '', region: 'South Karnataka', themesText: 'heritage', placesText: '', bestSeason: 'Oct–Feb', description: '', safetyTip: '', lat: '', lng: '' };
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState([]);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const startEdit = (d) => { setEditing(d.id); setForm({ ...d, themesText: d.themes.join(', '), placesText: d.places.join(', ') }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const submit = async (e) => {
    e.preventDefault();
    const errs = [];
    if (form.name.trim().length < 3) errs.push('District name is required.');
    if (!editing && districts.some((d) => d.name.toLowerCase() === form.name.trim().toLowerCase())) errs.push('A district with this name already exists.');
    if (form.description.trim().length < 15) errs.push('Description should be at least 15 characters.');
    if (!form.placesText.trim()) errs.push('Add at least one famous place (comma separated).');
    const hasLat = String(form.lat ?? '').trim() !== '', hasLng = String(form.lng ?? '').trim() !== '';
    if (hasLat !== hasLng) errs.push('Enter both latitude and longitude, or leave both blank.');
    if (hasLat && !(Number(form.lat) >= -90 && Number(form.lat) <= 90)) errs.push('Latitude must be between -90 and 90.');
    if (hasLng && !(Number(form.lng) >= -180 && Number(form.lng) <= 180)) errs.push('Longitude must be between -180 and 180.');
    setErrors(errs);
    if (errs.length) return;
    try { await saveDistrict({
      name: form.name.trim(), region: form.region, bestSeason: form.bestSeason,
      description: form.description.trim(), safetyTip: form.safetyTip.trim() || 'Follow local guidance and dial 112 in an emergency.',
      themes: form.themesText.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
      places: form.placesText.split(',').map((s) => s.trim()).filter(Boolean),
      ...(String(form.lat ?? '').trim() !== '' ? { lat: Number(form.lat), lng: Number(form.lng) } : {}),
    }, editing); } catch (err) { setErrors([err.message]); return; }
    notify(editing ? t('District updated') : t('District added'));
    setEditing(null); setForm(blank);
  };

  return (
    <main className="page">
      <h1>{t('District Management')}</h1>
      <form className="panel" onSubmit={submit} noValidate>
        <h2>{editing ? t('Edit district') : t('Add a district')}</h2>
        <div className="grid two">
          <Field label={t('District name')}><input value={form.name} onChange={(e) => set('name', e.target.value)} required /></Field>
          <Field label={t('Region')}><input value={form.region} onChange={(e) => set('region', e.target.value)} required /></Field>
          <Field label={t('Themes (comma separated)')}><input value={form.themesText} onChange={(e) => set('themesText', e.target.value)} placeholder={t('heritage, food, hills')} /></Field>
          <Field label={t('Best season')}><input value={form.bestSeason} onChange={(e) => set('bestSeason', e.target.value)} /></Field>
        </div>
        <Field label={t('Famous places (comma separated)')}><input value={form.placesText} onChange={(e) => set('placesText', e.target.value)} placeholder={t('Place 1, Place 2, Place 3')} /></Field>
        <Field label={t('Description')}><textarea rows="3" value={form.description} onChange={(e) => set('description', e.target.value)} required /></Field>
        <Field label={t('Safety tip')}><input value={form.safetyTip} onChange={(e) => set('safetyTip', e.target.value)} /></Field>
        <div className="grid two">
          <Field label={t('Map latitude (optional)')} hint={t('Used for the district map and live weather.')}><input inputMode="decimal" value={form.lat ?? ''} onChange={(e) => set('lat', e.target.value)} placeholder="12.4244" /></Field>
          <Field label={t('Map longitude (optional)')}><input inputMode="decimal" value={form.lng ?? ''} onChange={(e) => set('lng', e.target.value)} placeholder="75.7382" /></Field>
        </div>
        {errors.length > 0 && <div className="alert error" role="alert">{errors.map((e) => <p key={e}>{e}</p>)}</div>}
        <div className="row gap">
          <button className="btn primary" type="submit">{editing ? t('Save district') : t('Add district')}</button>
          {editing && <button className="btn secondary" type="button" onClick={() => { setEditing(null); setForm(blank); }}>{t('Cancel edit')}</button>}
        </div>
      </form>
      <div className="table-wrap"><table><thead><tr><th>{t('District')}</th><th>{t('Region')}</th><th>{t('Themes')}</th><th>{t('Best season')}</th><th>{t('Action')}</th></tr></thead>
        <tbody>{[...districts].sort((a, b) => a.name.localeCompare(b.name)).map((d) => (
          <tr key={d.id}><td><strong>{d.name}</strong></td><td>{d.region}</td><td>{d.themes.join(', ')}</td><td>{d.bestSeason}</td>
            <td><button className="btn secondary small" onClick={() => startEdit(d)}>{t('Edit')}</button></td></tr>
        ))}</tbody></table></div>
    </main>
  );
}

export function AdminTrips() {
  const { trips, saveTrip, deleteTrip, notify } = usePortal();
  const { t } = usePreferences();
  const blank = { title: '', days: 3, price: 8999, districtsText: 'Mysuru, Hassan', description: '', published: true };
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [errors, setErrors] = useState([]);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    const errs = [];
    if (form.title.trim().length < 5) errs.push('Trip title is required.');
    if (!(Number(form.days) >= 1)) errs.push('Days must be at least 1.');
    if (!(Number(form.price) > 0)) errs.push('Price per person must be more than ₹0.');
    if (form.description.trim().length < 20) errs.push('Description should be at least 20 characters.');
    setErrors(errs);
    if (errs.length) return;
    try { await saveTrip({ title: form.title.trim(), days: Number(form.days), price: Number(form.price), districts: form.districtsText.split(',').map((s) => s.trim()).filter(Boolean), description: form.description.trim(), published: !!form.published }, editing); } catch (err) { setErrors([err.message]); return; }
    notify(editing ? t('Curated trip updated') : t('Curated trip created'));
    setEditing(null); setForm(blank);
  };

  return (
    <main className="page">
      <h1>{t('Curated Trips')}</h1>
      <form className="panel" onSubmit={submit} noValidate>
        <h2>{editing ? t('Edit trip') : t('Create a curated trip')}</h2>
        <Field label={t('Trip title')}><input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder={t('e.g. 3-Day Coastal Karnataka')} required /></Field>
        <div className="grid three">
          <Field label={t('Days')}><input type="number" min="1" max="30" value={form.days} onChange={(e) => set('days', e.target.value)} required /></Field>
          <Field label={t('Price per person (₹)')}><input type="number" min="1" value={form.price} onChange={(e) => set('price', e.target.value)} required /></Field>
          <Field label={t('Districts (comma separated)')}><input value={form.districtsText} onChange={(e) => set('districtsText', e.target.value)} /></Field>
        </div>
        <Field label={t('Description')}><textarea rows="3" value={form.description} onChange={(e) => set('description', e.target.value)} required /></Field>
        <label className="radio"><input type="checkbox" checked={form.published} onChange={(e) => set('published', e.target.checked)} /> {t('Publish for tourists')}</label>
        {errors.length > 0 && <div className="alert error" role="alert">{errors.map((e) => <p key={e}>{e}</p>)}</div>}
        <div className="row gap"><button className="btn primary" type="submit">{editing ? t('Save trip') : t('Create trip')}</button>
          {editing && <button className="btn secondary" type="button" onClick={() => { setEditing(null); setForm(blank); }}>{t('Cancel edit')}</button>}</div>
      </form>
      <div className="stack">{trips.map((trip) => (
        <article key={trip.id} className="panel booking">
          <div className="row between wrap"><h3>{trip.emoji} {trip.title}</h3><span className={`status ${trip.published ? 'approved' : 'pending'}`}>{trip.published ? t('published') : t('draft')}</span></div>
          <p className="muted">{trip.days} {t('days')} · {trip.districts.join(' → ')} · {inr(trip.price)} {t('per person')}</p>
          <p>{trip.description}</p>
          <div className="row gap">
            <button className="btn secondary" onClick={() => { setEditing(trip.id); setForm({ ...trip, districtsText: trip.districts.join(', ') }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{t('Edit')}</button>
            <button className="btn secondary" onClick={async () => { try { await saveTrip({ ...trip, published: !trip.published }, trip.id); notify(trip.published ? 'Trip unpublished' : 'Trip published'); } catch (err) { notify(err.message); } }}>{trip.published ? t('Unpublish') : t('Publish')}</button>
            <button className="btn danger" onClick={async () => { if (window.confirm(`Delete "${trip.title}"?`)) { try { await deleteTrip(trip.id); notify(t('Trip deleted')); } catch (err) { notify(err.message); } } }}>{t('Delete')}</button>
          </div>
        </article>
      ))}</div>
    </main>
  );
}

export function AdminBookings() {
  const { bookings, setBookingStatus, notify } = usePortal();
  const { t } = usePreferences();
  return (
    <main className="page">
      <h1>{t('All Bookings')} ({bookings.length})</h1>
      <BookingTable bookings={bookings} onStatus={async (id, status) => { const err = await setBookingStatus(id, status); notify(err || `Booking ${id} marked ${status}`); }} />
    </main>
  );
}
