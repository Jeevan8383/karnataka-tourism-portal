# Smart Local Tourism Business Portal – Karnataka

> *Think Smart and Trip Smart*
>
> *Explore Every District. Discover Every Hidden Gem. Experience Karnataka.*

A BTech Community Project (course 25CBPR308, CSE Data Science) with a **React 18 + Vite frontend** and a **real Node.js backend with a SQLite database** (`node:http` REST API + `node:sqlite`, zero extra backend dependencies).

**Problem Statement 35:** *"Smart Local Tourism Business Portal — Develop a web platform promoting local tourism, home stays, guides, and cultural businesses with booking facilities."*
Aligned to **SDG 8** (Decent Work), **SDG 11** (Sustainable Communities) and **SDG 15** (Life on Land).

## Architecture

```
Browser (React app)
   │  fetch /api/*  (session cookie, HttpOnly)
   ▼
Node.js backend  (server/index.js → server/app.js, port 4000)
   │  REST API + role guards + validation
   ▼
SQLite database  (server/data/karnataka.db, WAL mode, created + seeded on first run)
```

- **Frontend** (`src/`): React, React Router, Vite, lucide-react. Dark/light mode and EN | ಕನ್ನಡ preferences are the only things still kept in `localStorage`.
- **Backend** (`server/`): Node.js built-in modules only — `node:http` for the REST API and `node:sqlite` for the database. No Express, no native modules to install. **Requires Node.js 22.5 or newer.**
- **Database** (`server/data/karnataka.db`): accounts, sessions, districts, listings, bookings, favourites, reviews, trip plans, curated trips, KYC and notifications all live here, so data is shared across browsers and survives restarts. The file is created and seeded automatically on first start; it is git-ignored and never shipped in the zip.

### Database tables

| Table | Stores |
| --- | --- |
| `users` | Tourist/business/admin accounts, scrypt password hash + salt, business details |
| `sessions` | Hashed session tokens with expiry (cookie holds the raw token) |
| `login_attempts` | Failed-login count and lockout time per email |
| `districts` | District name, region, themes, famous places, best season, description, safety tip, lat/lng |
| `listings` | Homestays, guides, cultural businesses (owner, price, capacity, status approved/pending/rejected) |
| `trips` | Admin curated trips (published/draft) |
| `bookings` | Listing/trip bookings with price breakup, payment label, status |
| `favourites` | Saved districts and listings per user |
| `reviews` | Listing reviews with rating |
| `planner_items` | Saved trip plans (districts, days, travellers, style) |
| `kyc` | Business KYC with masked PAN/Aadhaar only |
| `notifications` | In-app notifications per user (read/unread) |

## Running the portal (Windows laptop — easiest way)

1. Unzip the project and open the **`karnataka-tourism-portal`** folder (the folder that contains `package.json`).
2. Double-click **`START-PORTAL.bat`** inside that folder.
   - First run installs packages and builds the frontend (1–2 minutes).
   - It then starts the backend + database and opens the browser automatically.
3. Wait for the ready message in the black window:

   ```
   Backend + database ready: http://127.0.0.1:4000
   ```

4. Use the portal at **http://127.0.0.1:4000** and **keep the black window open** while using it. Press **Ctrl+C** in that window to stop.

### Running manually (PowerShell)

Open PowerShell **inside the `karnataka-tourism-portal` folder** (the one with `package.json`), then:

```powershell
node --version        # must be v22.5 or newer (backend uses node:sqlite)
npm.cmd install       # first time only
npm.cmd run build     # first time, and after frontend code changes
npm.cmd start         # backend + database + frontend on one port
```

Wait for `Backend + database ready: http://127.0.0.1:4000`, then open **http://127.0.0.1:4000**. Keep the terminal open; **Ctrl+C** stops the server.

### Development mode (two terminals)

```powershell
npm.cmd run server    # terminal 1: backend API + database on port 4000
npm.cmd run dev       # terminal 2: Vite frontend on http://127.0.0.1:5173 (proxies /api to 4000)
```

### Tests and database reset

```powershell
npm.cmd test          # 77 tests: logic unit tests + backend API integration + regression tests
npm.cmd run db:reset  # ⚠️ deletes ALL data and reseeds fresh demo data
```

> ⚠️ **`npm.cmd run db:reset` permanently deletes** every registered account, booking, listing, review and notification in `server/data/karnataka.db`, then reseeds the demo data. Normal starts never delete data. Use reset only when you want a clean demo.

If the page says **“Backend server is not reachable”**, the backend is not running: start it with `START-PORTAL.bat` or `npm.cmd start`, wait for the ready message, then click **Retry connection**.

## Demo logins

Nothing inside the portal is shown until you sign in. Three role portals (seeded into the database on first run):

| Portal | Route | Email | Password |
| --- | --- | --- | --- |
| Tourist / User | `/login/user` | `tourist@karnataka.demo` | `DemoUser123` |
| Business | `/login/business` | `business@karnataka.demo` | `Business123` |
| Admin | `/login/admin` | `admin@karnataka.demo` | `Admin123` |

**New here?** Tourists and businesses can **register their own account** (`/register/user`, `/register/business`). Accounts are stored in the database with unique emails; passwords must be at least 8 characters with a letter and a number (strength meter included). Admin accounts cannot self-register.

## Account security (server-side)

- Passwords are stored **only as salted scrypt hashes** in SQLite — never in plain text, never in the browser.
- Sessions use a random token in an **HttpOnly cookie**; only its SHA-256 hash is stored in the database. “Remember me” lasts 7 days, otherwise 1 day. Logout deletes the session on the server.
- **Lockout:** 5 failed login attempts lock that email for 60 seconds (enforced by the server, with countdown in the UI).
- Wrong password, wrong portal and unknown email all return the **same generic error**.
- **Role guards run on the server** for every protected API route — a tourist calling an admin API gets `403`, signed-out calls get `401`.
- **My Account** lets registered users change password (current verified, other sessions invalidated) or delete their account. Demo passwords cannot be changed or deleted.

## Features by portal

### Tourist portal
- **District Explorer** — browse/search Districts, filter by region, theme and best season, List/Map toggle, district detail with famous places, safety guidance and related listings.
- **Explore & Book directory** — Homestays, Guides and Cultural Businesses with search, district filter, max-price slider, sorting, verified badges and WhatsApp chat links.
- **Booking facilities** — homestay (dates, guests, rooms), guide (date, group size, language) and cultural experience (date, persons) booking with live price breakup (rate × quantity + 12% GST/fees), server-side date/guest validation, clearly labelled **simulated demo payment** (Demo UPI / Pay at property), confirmation with booking ID, **My Bookings** and cancellation. Curated trips can be booked too.
- **Favourites, Trip Planner** (route + budget estimate, saved in the database), **reviews**, and a **Safety** page (emergency 112).
- **Maps** — OpenStreetMap embed per district/listing (no API key) with **Open in Google Maps** / **Get Directions** links.
- **Live weather** — Open-Meteo current weather + 3-day forecast on district pages, cached 30 minutes, offline fallback with Retry.
- **Smarter Guide Agent** — understands themes, districts (Coorg/Hampi aliases), ₹ budgets, days, travellers, seasons, booking, weather and safety in **English and Kannada**; recommends with reasons and action buttons, builds day-wise itineraries, answers live weather, remembers follow-up context. Recommendations use the listings/districts loaded from the database.

### Notifications (all portals)
- Header **bell with unread badge**; notifications are stored per user in the database. Mark one/all read, clear, click through to the relevant page.
- Created by the server for: booking confirmed/cancelled, new booking received, listing approved/rejected, KYC approved/rejected, new booking/KYC/listing pending (admin), new curated trip published, new review, welcome.
- Optional browser notifications only after clicking “Enable browser notifications”. Email/SMS/WhatsApp alerts are **simulated** and labelled demo.

### Appearance and language (all portals)
- **Dark / Light mode** toggle in the header; choice saved in `localStorage`, first visit follows device setting.
- **EN | ಕನ್ನಡ** toggle switches the main UI between English and Kannada script. District/listing proper names and user data stay in English.

### Business portal
- Dashboard with listing/booking counts and earnings.
- Add / edit / delete own listings (validated on the server). New listings are *pending* until admin approval.
- Bookings received with status updates.
- **KYC onboarding** — only masked PAN/Aadhaar values are accepted and stored (server rejects unmasked IDs).

### Admin portal
- Analytics from the database: counts, revenue, bookings by status/district, listings by type.
- **Approvals** for KYC and pending listings, **district management**, **curated trips** CRUD + publish, **all bookings** with status updates.

## REST API (summary)

All routes are JSON under `/api`, errors as `{ "error": "..." }` with proper status codes.

| Area | Endpoints |
| --- | --- |
| Health | `GET /api/health` |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password`, `DELETE /api/auth/account` |
| Public | `GET /api/districts`, `GET /api/districts/:id`, `GET /api/listings?type=&district=&search=`, `GET /api/trips`, `GET /api/reviews?listingId=` |
| Tourist | `GET/POST /api/bookings`, `POST /api/bookings/:id/cancel`, `GET/POST/DELETE /api/favourites`, `POST /api/reviews`, `GET/POST/DELETE /api/planner`, `GET/DELETE /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all` |
| Business | `GET /api/business/listings`, `POST /api/listings`, `PUT/DELETE /api/listings/:id`, `GET /api/bookings` (received), `POST /api/bookings/:id/status`, `GET/POST /api/kyc` |
| Admin | `GET /api/admin/analytics`, `POST /api/admin/listings/:id/status`, `POST /api/admin/kyc/:id/status`, `POST /api/admin/districts`, `PUT /api/admin/districts/:id`, `POST /api/admin/trips`, `PUT/DELETE /api/admin/trips/:id`, `GET /api/bookings` (all), `GET /api/kyc` (all) |

## Project structure

```
karnataka-tourism-portal/
├── START-PORTAL.bat        # one-click Windows launcher (install, build, start, open browser)
├── index.html              # Vite entry page
├── package.json            # scripts: start / server / dev / build / test / db:reset
├── vite.config.js          # dev server 5173 with /api proxy to backend 4000
├── server/
│   ├── index.js            # backend entry point (port 4000, serves API + built frontend)
│   ├── app.js              # REST API routes, auth, role guards, validation, notifications
│   ├── db.js               # SQLite schema, seeding, scrypt password hashing
│   ├── reset.js            # npm run db:reset (delete + reseed — warning above)
│   └── data/               # karnataka.db lives here at runtime (git-ignored, not in zip)
├── src/
│   ├── main.jsx            # React root + router
│   ├── App.jsx             # routing, role guards, layout, login/register/account pages
│   ├── api.js              # frontend API client (fetch + session cookie)
│   ├── store.js            # app state loaded from the API + actions
│   ├── data.js             # seed data used by the backend on first run
│   ├── logic.js            # pricing, validation, search/filter, maps, weather, Guide Agent
│   ├── auth.js             # password policy + strength helpers for the UI
│   ├── i18n.js             # Kannada ⇄ English dictionary
│   ├── preferences.jsx     # dark/light + language preference
│   ├── components.jsx      # cards, map/weather panels, notification centre, Guide Agent
│   ├── views.jsx           # tourist pages
│   ├── portals.jsx         # business + admin pages
│   └── styles.css          # responsive design system + dark theme
└── tests/
    ├── logic.test.js       # unit tests (logic, i18n, maps, weather, Guide Agent)
    ├── api.test.js         # backend API integration tests (temp database)
    └── regressions.test.js # bug-fix regression tests
```

## Honest notes and limits

- **Payments are simulated** (Demo UPI / Pay at property). No real money, cards or UPI transactions.
- **Email/SMS/WhatsApp notifications are simulated**; in-app notifications are real database records.
- KYC validates ID *format* for the demo and stores masked values only — it is not real identity verification. Never enter real ID numbers.
- Demo listings, prices, ratings and bookings are realistic sample data, not real businesses or official statistics.
- Maps (OpenStreetMap/Google links) and weather (Open-Meteo) need internet; the rest works on the local network after loading. District coordinates are approximate headquarters locations.
- This is a **single-server demo backend**: SQLite on one laptop is perfect for a college demo, but production hosting should use HTTPS, a hosted database (e.g. PostgreSQL), backups and a real payment gateway.

## Team

- Kushal Gowda T S — 1RN25CD079
- P Jeevith Sai — 1RN25CD100
- Pruthvi Raj V — 1RN25CD108
- Jeevan G P — 1RN26CD800-T

**Guide:** Manujanth J P, Assistant Professor, RNS Institute of Technology, CSE (Data Science)
