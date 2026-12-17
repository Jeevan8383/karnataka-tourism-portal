import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BadgeCheck, CalendarDays, Heart, MapPin, Search, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { REGIONS, SEASONS, THEMES } from './data.js';
import { calcBookingPrice, estimateTripBudget, filterDistricts, filterListings, inr, listingCoords, todayISO, validateBooking } from './logic.js';
import { usePortal } from './store.js';
import { DistrictCard, Empty, Field, ListingCard, MapPanel, Stars, TYPE_LABEL, WeatherPanel } from './components.jsx';
import { usePreferences } from './preferences.jsx';

const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
export const bookingWhen = (b) => b.details.checkIn
  ? `${b.details.checkIn} → ${b.details.checkOut} · ${b.details.guests} guest(s), ${b.details.rooms} room(s)`
  : b.details.date
    ? `${b.details.date}${b.details.groupSize ? ` · group of ${b.details.groupSize} · ${b.details.language}` : ''}${b.details.persons ? ` · ${b.details.persons} person(s)` : ''}`
    : '';

export function Home() {
  const { session, districts, listings, trips, bookings } = usePortal();
  const { t } = usePreferences();
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const approved = listings.filter((l) => l.status === 'approved');
  const myBookings = bookings.filter((b) => b.customer === session.email);
  return (
    <main className="page">
      <section className="hero">
        <p className="eyebrow light">Think Smart and Trip Smart · SDGs 8 · 11 · 15</p>
        <h1>{t('Explore Every District.')}<br />{t('Discover Every Hidden Gem.')}<br />{t('Experience Karnataka.')}</h1>
        <p className="hero-sub">{t("Promoting local tourism, homestays, guides and cultural businesses — with booking facilities — across Karnataka's districts.")}</p>
        <form className="hero-search" onSubmit={(e) => { e.preventDefault(); navigate(`/districts?q=${encodeURIComponent(query)}`); }}>
          <label className="sr-only" htmlFor="home-search">{t('Search districts, places or businesses')}</label>
          <Search size={18} />
          <input id="home-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search Hampi, Kodagu, beaches, coffee…')} />
          <button className="btn primary" type="submit">{t('Search')}</button>
        </form>
        <div className="stats-row">
          <div><strong>{t('Districts')}</strong><span>{t('District Explorer')}</span></div>
          <div><strong>{approved.length}</strong><span>{t('Bookable listings')}</span></div>
          <div><strong>{trips.filter((t) => t.published).length}</strong><span>{t('Curated trips')}</span></div>
          <div><strong>{myBookings.length}</strong><span>{t('Your bookings')}</span></div>
        </div>
      </section>

      <section>
        <div className="row between"><h2>{t('Featured districts')}</h2><Link to="/districts">{t('View All Districts →')}</Link></div>
        <div className="grid cards">{districts.filter((d) => ['Kodagu', 'Vijayanagara', 'Udupi', 'Mysuru'].includes(d.name)).map((d) => <DistrictCard key={d.id} district={d} />)}</div>
      </section>

      <section>
        <div className="row between"><h2>{t('Top-rated homestays, guides & cultural businesses')}</h2><Link to="/explore">{t('Explore & book →')}</Link></div>
        <div className="grid cards">{[...approved].sort((a, b) => b.rating - a.rating).slice(0, 4).map((l) => <ListingCard key={l.id} listing={l} />)}</div>
      </section>

      <section className="panel sdg">
        <h2><Sparkles size={20} /> {t('Why this portal matters')}</h2>
        <div className="grid three">
          <p><strong>{t('SDG 8 — Decent Work:')}</strong> {t('bookings send income directly to homestay families, local guides and artisans.')}</p>
          <p><strong>{t('SDG 11 — Sustainable Communities:')}</strong> {t('district-wise promotion spreads tourism beyond a few crowded spots and protects heritage.')}</p>
          <p><strong>{t('SDG 15 — Life on Land:')}</strong> {t('nature guides and eco-homestays reward forest- and wildlife-friendly livelihoods.')}</p>
        </div>
      </section>
    </main>
  );
}

export function Districts() {
  const { districts } = usePortal();
  const { t } = usePreferences();
  const params = new URLSearchParams(window.location.search);
  const [query, setQuery] = useState(params.get('q') || '');
  const [region, setRegion] = useState('All');
  const [theme, setTheme] = useState('All');
  const [season, setSeason] = useState('All');
  const [sort, setSort] = useState('name');
  const [view, setView] = useState('list');
  const [mapDistrictId, setMapDistrictId] = useState('');
  const results = useMemo(() => filterDistricts(districts, { query, region, theme, season, sort }), [districts, query, region, theme, season, sort]);
  const mapDistrict = results.find((d) => d.id === mapDistrictId) || results[0];
  return (
    <main className="page">
      <h1>{t('Explore Districts')}</h1>
      <p className="muted">{t('Search by district or place, then filter by region, theme or best season.')}</p>
      <div className="filters" role="search">
        <Field label={t('Search')}><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('e.g. Hampi, beach, coffee')} /></Field>
        <Field label={t('Region')}><select value={region} onChange={(e) => setRegion(e.target.value)}><option value="All">{t('All')}</option>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select></Field>
        <Field label={t('Theme')}><select value={theme} onChange={(e) => setTheme(e.target.value)}><option value="All">{t('All')}</option>{THEMES.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label={t('Best season')}><select value={season} onChange={(e) => setSeason(e.target.value)}><option value="All">{t('All')}</option>{SEASONS.map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label={t('Sort')}><select value={sort} onChange={(e) => setSort(e.target.value)}><option value="name">{t('Name A–Z')}</option><option value="region">{t('Region')}</option></select></Field>
      </div>
      <div className="row between wrap">
        <p aria-live="polite">{t('Showing matching Districts')}</p>
        <div className="tabs" role="group" aria-label={t('District view')}>
          <button type="button" className={view === 'list' ? 'tab active' : 'tab'} aria-pressed={view === 'list'} onClick={() => setView('list')}>{t('List view')}</button>
          <button type="button" className={view === 'map' ? 'tab active' : 'tab'} aria-pressed={view === 'map'} onClick={() => setView('map')}>🗺 {t('Map view')}</button>
        </div>
      </div>
      {results.length === 0
        ? <Empty title={t('No districts match')} text={t('Try a different search word or clear a filter.')} />
        : view === 'map' && mapDistrict ? (
          <div className="stack">
            <Field label={t('Choose a district to view on the map')}>
              <select value={mapDistrict.id} onChange={(e) => setMapDistrictId(e.target.value)}>
                {results.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.region})</option>)}
              </select>
            </Field>
            <MapPanel title={mapDistrict.name} query={`${mapDistrict.name}, Karnataka`} lat={mapDistrict.lat} lng={mapDistrict.lng} />
            <div className="row gap wrap">
              <Link className="btn primary" to={`/districts/${mapDistrict.id}`}>{t('Explore district')}: {mapDistrict.name}</Link>
              {results.slice(0, 8).map((d) => (
                <button key={d.id} type="button" className={`chip ${d.id === mapDistrict.id ? 'action-chip' : ''}`} onClick={() => setMapDistrictId(d.id)}>{d.name}</button>
              ))}
            </div>
          </div>
        ) : <div className="grid cards">{results.map((d) => <DistrictCard key={d.id} district={d} />)}</div>}
    </main>
  );
}

export function DistrictDetail() {
  const { id } = useParams();
  const { districts, listings } = usePortal();
  const { t } = usePreferences();
  const district = districts.find((d) => d.id === id);
  if (!district) return <main className="page"><Empty title={t('District not found')} text={t('This district may have been removed.')} /><Link className="btn primary" to="/districts">{t('Back to districts')}</Link></main>;
  const related = listings.filter((l) => l.status === 'approved' && l.district === district.name);
  return (
    <main className="page">
      <p className="eyebrow"><MapPin size={14} /> {district.region}</p>
      <h1>{district.name}</h1>
      <p className="lead">{district.description}</p>
      <div className="grid three">
        <section className="panel"><h2>{t('Famous places')}</h2><ul>{district.places.map((p) => <li key={p}>{p}</li>)}</ul></section>
        <section className="panel"><h2>{t('Best season')}</h2><p><CalendarDays size={16} /> {district.bestSeason}</p><div className="tags">{district.themes.map((t) => <span key={t} className="tag">{t}</span>)}</div></section>
        <section className="panel"><h2><ShieldCheck size={18} /> {t('Safety guidance')}</h2><p>{district.safetyTip}</p><p className="muted">{t('Emergency anywhere in India:')} <strong>112</strong></p></section>
      </div>
      <div className="grid two align-start">
        <MapPanel title={district.name} query={`${district.name}, Karnataka`} lat={district.lat} lng={district.lng} />
        <WeatherPanel place={district} />
      </div>
      <h2>{t('Homestays, guides & cultural businesses in')} {district.name}</h2>
      {related.length === 0
        ? <Empty title={t('No listings here yet')} text={t('Local businesses from this district can join through the Business portal. Meanwhile, explore nearby districts.')} />
        : <div className="grid cards">{related.map((l) => <ListingCard key={l.id} listing={l} />)}</div>}
    </main>
  );
}

export function Explore() {
  const { listings, districts } = usePortal();
  const { t } = usePreferences();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('All');
  const [district, setDistrict] = useState('All');
  const [maxPrice, setMaxPrice] = useState(3000);
  const [sort, setSort] = useState('rating');
  const results = useMemo(() => filterListings(listings, { query, type, district, maxPrice, sort }), [listings, query, type, district, maxPrice, sort]);
  return (
    <main className="page">
      <h1>{t('Homestays, Guides & Cultural Businesses')}</h1>
      <p className="muted">{t('Every listing below can be booked. Payment is simulated for this demo — no real money moves.')}</p>
      <div className="tabs" role="tablist" aria-label={t('Listing type')}>
        {[['All', 'All'], ['homestay', '🏡 Homestays'], ['guide', '🧭 Guides'], ['cultural', '🎨 Cultural Businesses']].map(([value, label]) => (
          <button key={value} role="tab" aria-selected={type === value} className={type === value ? 'tab active' : 'tab'} onClick={() => setType(value)}>{t(label)}</button>
        ))}
      </div>
      <div className="filters">
        <Field label={t('Search')}><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search name, district, experience')} /></Field>
        <Field label={t('District')}><select value={district} onChange={(e) => setDistrict(e.target.value)}><option value="All">{t('All')}</option>{districts.map((d) => <option key={d.id}>{d.name}</option>)}</select></Field>
        <Field label={`${t('Max price')}: ${inr(maxPrice)}`}><input type="range" min="400" max="3000" step="100" value={maxPrice} onChange={(e) => setMaxPrice(Number(e.target.value))} /></Field>
        <Field label={t('Sort')}><select value={sort} onChange={(e) => setSort(e.target.value)}><option value="rating">{t('Top rated')}</option><option value="price-low">{t('Price: low to high')}</option><option value="price-high">{t('Price: high to low')}</option><option value="name">{t('Name A–Z')}</option></select></Field>
      </div>
      <p aria-live="polite">{results.length} {t('listing(s) found')}</p>
      {results.length === 0
        ? <Empty title={t('Nothing matches those filters')} text={t('Try raising the max price or choosing another district.')} />
        : <div className="grid cards">{results.map((l) => <ListingCard key={l.id} listing={l} />)}</div>}
    </main>
  );
}

export function ListingDetail() {
  const { id } = useParams();
  const portal = usePortal();
  const { t } = usePreferences();
  const listing = portal.listings.find((l) => l.id === id && l.status === 'approved');
  const [details, setDetails] = useState({ checkIn: addDays(7), checkOut: addDays(9), guests: 2, rooms: 1, date: addDays(7), groupSize: 2, language: 'English', persons: 2 });
  const [stage, setStage] = useState('details');
  const [payment, setPayment] = useState('Demo UPI (simulated)');
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState([]);
  const [done, setDone] = useState(null);
  const [review, setReview] = useState({ rating: 5, text: '' });

  if (!listing) return <main className="page"><Empty title={t('Listing not found')} text={t('It may be pending approval or removed.')} /><Link className="btn primary" to="/explore">{t('Back to explore')}</Link></main>;

  const price = calcBookingPrice(listing, details);
  const reviews = portal.reviews.filter((r) => r.listingId === listing.id);
  const set = (k, v) => setDetails((d) => ({ ...d, [k]: v }));

  const toPayment = (e) => {
    e.preventDefault();
    const errs = validateBooking(listing, details);
    setErrors(errs);
    if (errs.length === 0) setStage('payment');
  };
  const confirm = async (e) => {
    e.preventDefault();
    if (!agreed) { setErrors([t('Please confirm you understand this is a simulated demo payment.')]); return; }
    try {
      const booking = await portal.addBooking({ listing, details, price, payment });
      setDone(booking);
      setStage('done');
      portal.notify(`Booking confirmed: ${booking.id}`);
    } catch (err) { setErrors([err.message]); }
  };

  return (
    <main className="page">
      <p className="eyebrow">{t(TYPE_LABEL[listing.type])} · {listing.district} {listing.verified && <span className="verified"><BadgeCheck size={14} /> {t('Verified local business')}</span>}</p>
      <h1>{listing.emoji} {listing.name}</h1>
      <p className="lead">{listing.description}</p>
      <div className="row gap wrap"><Stars rating={listing.rating} /><span className="muted">{listing.reviewsCount} {t('reviews')}</span><strong>{inr(listing.price)} {listing.unit}</strong><span className="muted">{t('Capacity')}: {listing.capacity}</span></div>
      <div className="tags">{(listing.features || []).map((f) => <span key={f} className="tag">{f}</span>)}</div>

      <div className="grid two align-start">
        <section className="panel" aria-label="Booking">
          <h2>{t('Book this')} {t(TYPE_LABEL[listing.type])}</h2>
          {stage === 'done' && done ? (
            <div className="success" role="status">
              <h3>✅ {t('Booking confirmed!')}</h3>
              <p>{t('Booking ID')}: <strong>{done.id}</strong></p>
              <p>{done.listingName} · {bookingWhen(done)}</p>
              <p>{t('Total')}: <strong>{inr(done.total)}</strong> · {t(done.payment)}</p>
              <div className="row gap"><Link className="btn primary" to="/bookings">{t('View My Bookings')}</Link><Link className="btn secondary" to="/explore">{t('Book something else')}</Link></div>
            </div>
          ) : stage === 'details' ? (
            <form onSubmit={toPayment} noValidate>
              {listing.type === 'homestay' && <>
                <div className="grid two">
                  <Field label={t('Check-in date')}><input type="date" min={todayISO()} value={details.checkIn} onChange={(e) => set('checkIn', e.target.value)} required /></Field>
                  <Field label={t('Check-out date')}><input type="date" min={todayISO()} value={details.checkOut} onChange={(e) => set('checkOut', e.target.value)} required /></Field>
                  <Field label={t('Guests')}><input type="number" min="1" max={listing.capacity} value={details.guests} onChange={(e) => set('guests', Number(e.target.value))} required /></Field>
                  <Field label={t('Rooms')}><input type="number" min="1" max="10" value={details.rooms} onChange={(e) => set('rooms', Number(e.target.value))} required /></Field>
                </div>
              </>}
              {listing.type === 'guide' && <>
                <Field label={t('Tour date')}><input type="date" min={todayISO()} value={details.date} onChange={(e) => set('date', e.target.value)} required /></Field>
                <div className="grid two">
                  <Field label={t('Group size')}><input type="number" min="1" max={listing.capacity} value={details.groupSize} onChange={(e) => set('groupSize', Number(e.target.value))} required /></Field>
                  <Field label={t('Preferred language')}><select value={details.language} onChange={(e) => set('language', e.target.value)}><option value="English">{t('English')}</option><option value="Kannada">{t('Kannada')}</option><option value="Hindi">{t('Hindi')}</option><option value="Tamil">{t('Tamil')}</option><option value="Telugu">{t('Telugu')}</option></select></Field>
                </div>
              </>}
              {listing.type === 'cultural' && <>
                <Field label={t('Experience date')}><input type="date" min={todayISO()} value={details.date} onChange={(e) => set('date', e.target.value)} required /></Field>
                <Field label={t('Persons')}><input type="number" min="1" max={listing.capacity} value={details.persons} onChange={(e) => set('persons', Number(e.target.value))} required /></Field>
              </>}
              <PriceBreakup price={price} listing={listing} />
              {errors.length > 0 && <div className="alert error" role="alert">{errors.map((e) => <p key={e}>{e}</p>)}</div>}
              <button className="btn primary full" type="submit">{t('Continue to demo payment')}</button>
            </form>
          ) : (
            <form onSubmit={confirm}>
              <h3>{t('Demo payment (simulated)')}</h3>
              <p className="muted">{t('This is a student demo. No real payment is taken and no card details are collected.')}</p>
              <PriceBreakup price={price} listing={listing} />
              <fieldset>
                <legend>{t('Payment method')}</legend>
                {['Demo UPI (simulated)', 'Pay at property'].map((m) => (
                  <label key={m} className="radio"><input type="radio" name="payment" value={m} checked={payment === m} onChange={() => setPayment(m)} /> {t(m)}</label>
                ))}
              </fieldset>
              <label className="radio"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> {t('I understand this payment is simulated for demonstration.')}</label>
              {errors.length > 0 && <div className="alert error" role="alert">{errors.map((e) => <p key={e}>{e}</p>)}</div>}
              <div className="row gap">
                <button className="btn secondary" type="button" onClick={() => setStage('details')}>{t('← Back')}</button>
                <button className="btn primary grow" type="submit">{t('Confirm booking')} · {inr(price.total)}</button>
              </div>
            </form>
          )}
        </section>

        <div className="stack">
        <MapPanel compact title={listing.name} query={`${listing.name}, ${listing.district}, Karnataka`}
          lat={listingCoords(listing, portal.districts)?.lat} lng={listingCoords(listing, portal.districts)?.lng} />
        <section className="panel" aria-label="Reviews">
          <h2>{t('Reviews')}</h2>
          {reviews.length === 0 ? <p className="muted">{t('No reviews yet — be the first after your visit.')}</p>
            : reviews.map((r) => <article key={r.id} className="review"><div className="row between"><strong>{r.author}</strong><Stars rating={r.rating} /></div><p>{r.text}</p><small className="muted">{r.createdAt}</small></article>)}
          <form onSubmit={async (e) => { e.preventDefault(); if (!review.text.trim()) return; try { await portal.addReview(listing.id, review.rating, review.text.trim()); setReview({ rating: 5, text: '' }); portal.notify(t('Review published. Thank you!')); } catch (err) { portal.notify(err.message); } }}>
            <Field label={t('Your rating')}><select value={review.rating} onChange={(e) => setReview({ ...review, rating: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} {n > 1 ? t('stars') : t('star')}</option>)}</select></Field>
            <Field label={t('Your review')}><textarea rows="3" value={review.text} onChange={(e) => setReview({ ...review, text: e.target.value })} placeholder={t('How was your experience?')} required /></Field>
            <button className="btn secondary" type="submit">{t('Publish review')}</button>
          </form>
        </section>
        </div>
      </div>
    </main>
  );
}

export function PriceBreakup({ price, listing }) {
  const { t } = usePreferences();
  return (
    <div className="price-box" aria-label={t('Price breakup')}>
      <div className="row between"><span>{inr(price.price)} × {price.unitLabel}</span><span>{inr(price.subtotal)}</span></div>
      <div className="row between"><span>{t('GST & fees (12%)')}</span><span>{inr(price.tax)}</span></div>
      <div className="row between total"><strong>{t('Total')}</strong><strong>{inr(price.total)}</strong></div>
      {listing && <small className="muted">{t('Free cancellation from My Bookings before the visit (demo policy).')}</small>}
    </div>
  );
}

export function MyBookings() {
  const { bookings, session, setBookingStatus, notify } = usePortal();
  const { t } = usePreferences();
  const mine = bookings.filter((b) => b.customer === session.email);
  return (
    <main className="page">
      <h1>{t('My Bookings')}</h1>
      {mine.length === 0 ? <><Empty title={t('No bookings yet')} text={t('Book a homestay, guide or cultural experience and it will appear here.')} /><Link className="btn primary" to="/explore">{t('Explore & book')}</Link></>
        : <div className="stack">{mine.map((b) => (
          <article key={b.id} className="panel booking">
            <div className="row between wrap"><h3>{b.listingName}</h3><span className={`status ${b.status}`}>{t(b.status)}</span></div>
            <p className="muted">{t(TYPE_LABEL[b.type])} · {b.district} · {t('Booking ID')} <strong>{b.id}</strong></p>
            <p><CalendarDays size={15} /> {bookingWhen(b)}</p>
            <p>{t('Total')} <strong>{inr(b.total)}</strong> · {t(b.payment)}</p>
            {b.status === 'confirmed' && <button className="btn danger" onClick={async () => { const err = await setBookingStatus(b.id, 'cancelled'); notify(err || `${t('Booking ID')} ${b.id} ${t('cancelled')}`); }}>{t('Cancel booking')}</button>}
          </article>
        ))}</div>}
    </main>
  );
}

export function Favourites() {
  const { favourites, districts, listings } = usePortal();
  const { t } = usePreferences();
  const favDistricts = districts.filter((d) => favourites.districts.includes(d.id));
  const favListings = listings.filter((l) => favourites.listings.includes(l.id));
  return (
    <main className="page">
      <h1><Heart size={24} /> {t('Your favourites')}</h1>
      <h2>{t('Saved districts')}</h2>
      {favDistricts.length === 0 ? <Empty title={t('No saved districts')} text={t('Tap the heart on any district card to save it here.')} />
        : <div className="grid cards">{favDistricts.map((d) => <DistrictCard key={d.id} district={d} />)}</div>}
      <h2>{t('Saved homestays, guides & experiences')}</h2>
      {favListings.length === 0 ? <Empty title={t('No saved listings')} text={t('Tap the heart on any listing to save it here.')} />
        : <div className="grid cards">{favListings.map((l) => <ListingCard key={l.id} listing={l} />)}</div>}
    </main>
  );
}

export function Planner() {
  const { districts, planner, setPlanner } = usePortal();
  const { t } = usePreferences();
  const selected = planner?.districts || [];
  const days = planner?.days || 3;
  const travellers = planner?.travellers || 2;
  const style = planner?.style || 'comfort';
  const [query, setQuery] = useState('');
  const budget = estimateTripBudget({ days, travellers, style });
  const toggle = (name) => setPlanner({ districts: selected.includes(name) ? selected.filter((x) => x !== name) : [...selected, name] });
  const setDays = (v) => setPlanner({ days: v });
  const setTravellers = (v) => setPlanner({ travellers: v });
  const setStyle = (v) => setPlanner({ style: v });
  const visible = districts.filter((d) => d.name.toLowerCase().includes(query.toLowerCase()));
  return (
    <main className="page">
      <h1>{t('Trip Planner')}</h1>
      <p className="muted">{t('Pick districts, set days and travellers, and get an instant budget estimate.')}</p>
      <div className="grid two align-start">
        <section className="panel">
          <Field label={t('Search districts')}><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Filter district list')} /></Field>
          <div className="check-list">
            {visible.map((d) => (
              <label key={d.id} className="radio"><input type="checkbox" checked={selected.includes(d.name)} onChange={() => toggle(d.name)} /> {d.name} <span className="muted">({d.region})</span></label>
            ))}
          </div>
        </section>
        <section className="panel">
          <h2>{t('Your itinerary')}</h2>
          {selected.length === 0 ? <p className="muted">{t('Select at least one district to build your route.')}</p>
            : <ol className="itinerary">{selected.map((name, i) => {
              const d = districts.find((x) => x.name === name);
              return <li key={name}><strong>{t('Stop')} {i + 1}: {name}</strong><br /><span className="muted">{d?.places.join(' · ')} · {t('Best')}: {d?.bestSeason}</span>{d && <> <Link to={`/districts/${d.id}`}>{t('View')}</Link></>}</li>;
            })}</ol>}
          <div className="grid three">
            <Field label={t('Days')}><input type="number" min="1" max="30" value={days} onChange={(e) => setDays(Number(e.target.value))} /></Field>
            <Field label={t('Travellers')}><input type="number" min="1" max="20" value={travellers} onChange={(e) => setTravellers(Number(e.target.value))} /></Field>
            <Field label={t('Travel style')}><select value={style} onChange={(e) => setStyle(e.target.value)}><option value="budget">{t('Budget')}</option><option value="comfort">{t('Comfort')}</option><option value="premium">{t('Premium')}</option></select></Field>
          </div>
          <div className="price-box">
            <div className="row between"><span>{t('Stay, food & activities')} ({inr(budget.perDay)}{t('/person/day')})</span><span>{inr(budget.stayFood)}</span></div>
            <div className="row between"><span>{t('Local transport estimate (25%)')}</span><span>{inr(budget.transport)}</span></div>
            <div className="row between total"><strong>{t('Estimated budget')}</strong><strong>{inr(budget.total)}</strong></div>
            <small className="muted">{t('Estimate only — actual homestay/guide prices are shown on each listing.')}</small>
          </div>
          <Link className="btn primary" to="/explore">{t('Book stays & guides for this trip')}</Link>
        </section>
      </div>
    </main>
  );
}

export function Trips() {
  const portal = usePortal();
  const { t } = usePreferences();
  const [bookingTrip, setBookingTrip] = useState(null);
  const [form, setForm] = useState({ date: addDays(10), persons: 2 });
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState([]);
  const [done, setDone] = useState(null);
  const published = portal.trips.filter((t) => t.published);

  const confirm = async (trip) => {
    const asListing = { ...trip, type: 'trip', capacity: 30, owner: 'admin@karnataka.demo' };
    const errs = validateBooking(asListing, form);
    if (!agreed) errs.push(t('I understand payment is simulated (demo).'));
    setErrors(errs);
    if (errs.length) return;
    const price = calcBookingPrice(asListing, form);
    try {
      const booking = await portal.addBooking({ listing: { ...asListing, district: trip.districts.join(', ') }, details: form, price, payment: 'Demo UPI (simulated)' });
      setDone(booking);
      portal.notify(`Trip booked: ${booking.id}`);
    } catch (err) { setErrors([err.message]); }
  };

  return (
    <main className="page">
      <h1>{t('Curated Trips')}</h1>
      <p className="muted">{t('Ready-made Karnataka routes published by the portal team. Book a seat with the simulated demo payment.')}</p>
      {done && <div className="success" role="status"><h3>✅ {t('Trip booking confirmed')}: {done.id}</h3><p>{done.listingName} · {bookingWhen(done)} · {inr(done.total)}</p><Link className="btn primary" to="/bookings">{t('View My Bookings')}</Link></div>}
      {published.length === 0 ? <Empty title={t('No curated trips published')} text={t('Check back soon, or plan your own route in the Trip Planner.')} />
        : <div className="grid cards">{published.map((trip) => (
          <article key={trip.id} className="card"><div className="card-body">
            <p className="eyebrow">{trip.days} {t('days')} · {trip.districts.join(' → ')}</p>
            <h3>{trip.emoji} {trip.title}</h3>
            <p>{trip.description}</p>
            <p><strong>{inr(trip.price)}</strong> <span className="muted">{t('per person')}</span></p>
            {bookingTrip === trip.id ? (
              <form onSubmit={(e) => { e.preventDefault(); confirm(trip); }}>
                <Field label={t('Start date')}><input type="date" min={todayISO()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required /></Field>
                <Field label={t('Persons')}><input type="number" min="1" max="30" value={form.persons} onChange={(e) => setForm({ ...form, persons: Number(e.target.value) })} required /></Field>
                <PriceBreakup price={calcBookingPrice({ type: 'trip', price: trip.price }, form)} />
                <label className="radio"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> {t('I understand payment is simulated (demo).')}</label>
                {errors.length > 0 && <div className="alert error" role="alert">{errors.map((e) => <p key={e}>{e}</p>)}</div>}
                <div className="row gap"><button type="button" className="btn secondary" onClick={() => setBookingTrip(null)}>{t('Cancel')}</button><button className="btn primary grow" type="submit">{t('Confirm trip booking')}</button></div>
              </form>
            ) : <button className="btn primary full" onClick={() => { setBookingTrip(trip.id); setErrors([]); setAgreed(false); }}>{t('Book this trip')}</button>}
          </div></article>
        ))}</div>}
    </main>
  );
}

export function Safety() {
  const { districts } = usePortal();
  const { t } = usePreferences();
  return (
    <main className="page">
      <h1><ShieldCheck size={26} /> {t('Safety Guidance')}</h1>
      <section className="panel">
        <h2>{t('Emergency')}: 112</h2>
        <p>{t('Dial')} <strong>112</strong> {t('anywhere in India for police, fire or ambulance. Share your itinerary with family, prefer verified listings, agree prices before you start, and keep digital copies of ID and bookings.')}</p>
        <ul>
          <li><strong>{t('Beaches')}:</strong> {t('swim only in lifeguard zones; respect rip-current warnings.')}</li>
          <li><strong>{t('Hills & ghats')}:</strong> {t('fog and rain make roads slippery — avoid night driving in monsoon.')}</li>
          <li><strong>{t('Wildlife')}:</strong> {t('keep distance, never feed animals, use authorised safari operators.')}</li>
          <li><strong>{t('Temples & heritage')}:</strong> {t('dress modestly, remove footwear where required, ask before photographing people.')}</li>
        </ul>
      </section>
      <h2>{t('District safety tips')}</h2>
      <div className="grid cards">{districts.map((d) => (
        <article key={d.id} className="card"><div className="card-body"><h3>{d.name}</h3><p>{d.safetyTip}</p><Link to={`/districts/${d.id}`}>{t('Explore')} {d.name} →</Link></div></article>
      ))}</div>
      <section className="panel sdg">
        <h2>{t('Our SDG commitment')}</h2>
        <p><strong>SDG 8</strong> {t('Decent Work & Economic Growth')} · <strong>SDG 11</strong> {t('Sustainable Cities & Communities')} · <strong>SDG 15</strong> {t('Life on Land')}. {t("Booking local homestays, guides and cultural businesses keeps tourism income in Karnataka's districts.")}</p>
      </section>
    </main>
  );
}
