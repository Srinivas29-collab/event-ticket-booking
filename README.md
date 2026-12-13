# TicketHub – Event Ticket Booking System

A full-stack event ticket booking app built for an internship assessment. Users browse and search upcoming events and book/cancel tickets; admins manage events and seat capacity. The backend was built test-first (Red → Green → Refactor) and is protected against overbooking with atomic SQLite transactions.

## Features
- **Auth:** register/login with bcrypt-hashed passwords and JWT; role-based access (`user` / `admin`). Public registration can only create normal users; admins are created with a seed script.
- **Events:** admin create/update/delete, unique event codes (case-insensitive), upcoming list, search by name, venue, category, date range and price range.
- **Bookings:** book tickets, view own history, owner-only cancellation (before the event starts), admin add-seats.
- **Safety:** transactional bookings with conditional updates (no overbooking, no double seat restoration), money stored as integer minor units, input validation, meaningful status codes.
- **Frontend:** responsive React SPA (protected routes, filters, booking modal with live total, My Bookings, admin dashboard, toasts, loading and empty states).

## Tech stack
Node.js · Express · better-sqlite3 (SQLite) · JWT · bcryptjs · Vitest · Supertest · React · Vite · Tailwind CSS v4 · React Router · Axios

## Architecture
```
backend/
  src/
    app.js            # createApp({ db, config }) – wiring, used by server and tests
    server.js         # entry point
    config.js         # env loading
    db/               # schema.js, index.js (openDb), seedAdmin.js
    routes/           # URL -> controller, auth/role middleware applied here
    controllers/      # HTTP <-> service translation
    services/         # business rules (auth, events, bookings) – no Express types
    middleware/       # authenticate, requireAdmin, error handler
    utils/            # money (minor units), id parsing
  scripts/seed-admin.js
  tests/              # Vitest + Supertest, isolated temp SQLite DB per test
frontend/src/         # api/, context/ (auth, toast), components/, pages/, utils/
e2e/run_e2e.py        # Playwright script that drives the real UI
docs/                 # screenshots, test-report.txt, coverage-report.txt
```
Services receive the database via dependency injection, so tests use a throw-away temp-file database and never touch real data.

## Setup
Requires Node.js (developed and tested on v22 LTS). `better-sqlite3` is pinned to 12.9.0 because it ships prebuilt Windows/Linux/macOS binaries for Node 20/22 (13.2.0 did not for Windows, which forced a C++ compile). If install still tries to compile, install the Visual Studio Build Tools "Desktop development with C++" workload.
```bash
# Backend
cd backend
cp .env.example .env          # then set a long random JWT_SECRET and admin credentials
npm install
npm run seed:admin            # creates the admin from ADMIN_* env vars (min 12-char password)
npm run dev                   # API on http://localhost:4000

# Frontend (new terminal)
cd frontend
npm install
npm run dev                   # http://localhost:5173 (proxies /api to :4000)
```
Production: `NODE_ENV=production` requires `JWT_SECRET` to be set; `npm run build` in `frontend/` creates `dist/`.

## Tests
```bash
cd backend
npm test                 # run all tests
npm run test:coverage    # tests + coverage
```
**Latest actual results** (full output in `docs/test-report.txt` and `docs/coverage-report.txt`):
- 6 test files, **124 tests passed**, 0 failed
- Coverage: **95.27 % statements, 91.56 % branches, 100 % functions, 97.04 % lines**

Covered: registration/duplicates/hashing/login, invalid or missing/expired JWT, admin authorization, event CRUD + search, duplicate codes on create and update, booking totals, zero/negative/fractional/missing/excessive tickets, sold-out and past events, unchanged seats after invalid requests, concurrent booking (parallel requests and two separate DB connections), user-specific history, cancellation + seat restoration, unauthorized/double/past-event cancellation, parallel double-cancel, admin seat additions and invalid quantities.

**End-to-end (real browser):** `e2e/run_e2e.py` (Playwright, Python) drives the running app: admin creates events, a user registers, searches, books, sells out an event, cancels and sees seats restored, plus a mobile viewport. It passed on the last run; the screenshots below came from that run. To rerun: start backend + frontend, `pip install playwright && playwright install chromium`, then `python e2e/run_e2e.py` (the script expects a fresh DB with the admin from its header seeded).

## API
All endpoints except register/login require `Authorization: Bearer <token>`. Errors: `{ "error": "message" }`.

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/api/auth/register` | public | `{name,email,password}` → 201, always role `user` |
| POST | `/api/auth/login` | public | `{email,password}` → `{token,user}` |
| GET | `/api/auth/me` | auth | current user |
| GET | `/api/events` | auth | upcoming events, soonest first |
| GET | `/api/events/search` | auth | query: `name, venue, category, dateFrom, dateTo, minPrice, maxPrice` (upcoming only, AND-combined) |
| GET | `/api/events/:id` | auth | one event |
| POST | `/api/events` | admin | `{eventCode,name,venue,category,dateTime,ticketPrice,seatsAvailable}`; date must be in the future |
| PUT | `/api/events/:id` | admin | partial update |
| DELETE | `/api/events/:id` | admin | 409 if the event has any bookings |
| POST | `/api/events/:id/book` | auth | `{tickets}` → 201 booking |
| POST | `/api/events/:id/add-seats` | admin | `{seats}` positive whole number |
| GET | `/api/bookings/me` | auth | own bookings (incl. cancelled), newest first, with event details |
| POST | `/api/bookings/:id/cancel` | owner | restores seats |

Status codes: `400` malformed input · `401` missing/invalid token or credentials · `403` not allowed (role or not owner) · `404` not found · `409` state conflict (duplicate code/email, sold out, not enough seats, event started, already cancelled, event has bookings) · `413` body too large.

## Design decisions
- **Money:** prices are stored and calculated as integer minor units (`ticket_price_minor`, `total_price_minor`); the API also returns decimal values for display. A booking stores its total at booking time, so later price edits don't change history.
- **No overbooking:** each booking runs in a `BEGIN IMMEDIATE` transaction using `UPDATE … WHERE seats_available >= ? AND date_time > ?`; the CHECK constraint `seats_available >= 0` is a second line of defence.
- **No duplicate seat restoration:** cancellation uses `UPDATE … WHERE status='confirmed'` and restores seats only if that update changed a row.
- **Preserving history:** events with any bookings (even cancelled) cannot be deleted (`409`, plus `ON DELETE RESTRICT` in the schema). Bookings are never deleted.
- **Roles are read from the database** on every request, not trusted from the JWT payload.
- **Login** returns the same message for unknown email and wrong password, and does a dummy hash compare to reduce user enumeration.
- **Search** returns upcoming events only; `%`/`_` in text filters are escaped.

## Known limitations
No rate limiting, refresh tokens or email verification; JWT is kept in `localStorage` (acceptable for this scope, HttpOnly cookies would be stronger); the admin list shows upcoming events only; no frontend unit tests (the UI is verified by the Playwright script); deployment was not attempted.

## Screenshots (from the real running app)
| | |
|---|---|
| ![Login](docs/screenshots/01-login.png) | ![Register](docs/screenshots/02-register.png) |
| ![Dashboard](docs/screenshots/03-dashboard.png) | ![Search](docs/screenshots/04-search.png) |
| ![Booking modal](docs/screenshots/05-booking-modal.png) | ![Admin](docs/screenshots/06-admin-dashboard.png) |
| ![Sold out](docs/screenshots/07-sold-out.png) | ![My bookings](docs/screenshots/08-my-bookings.png) |
| ![Cancelled](docs/screenshots/09-booking-cancelled.png) | ![Mobile](docs/screenshots/10-mobile-dashboard.png) |

## Git history and TDD
Backend modules follow RED → GREEN commits: a `test:` commit with the failing suite (run and observed failing) precedes each `feat:` commit (database, auth, events, bookings, admin seed). Honest notes: one `test:` commit (app-level/config tests) was added *after* the code to raise coverage and says so; one commit message was amended locally before pushing to correct a test count. The frontend was built after the backend and verified through the Playwright run rather than unit tests.

## My AI Usage
**Tools:** Claude (Anthropic) for this project.

**Actual usage:** Claude generated the project structure, backend code, tests, React frontend, E2E script and this README from the assessment requirements, running the tests, builds and browser checks itself in a sandbox and committing each TDD stage with a `Co-authored-by: Claude <AI@users.noreply.github.com>` trailer. Test counts, coverage numbers and screenshots in this repo come from actual runs.

**My contribution:** *I provided the project requirements to the AI and selected the technology stack. I set up the frontend and backend on my local system, configured the environment variables, and resolved configuration and connectivity issues. I manually tested user registration, admin login, event creation, editing, deletion, search filters, ticket booking, and cancellation. I also verified that seat availability was correctly updated after booking and cancellation.*

**Workflow reflection:** *Using AI helped me speed up development and understand the Test-Driven Development (TDD) approach. I learned how the frontend, backend, database, and authentication work together. Running and testing the application locally helped me identify and resolve configuration issues. In the future, I would like to write more test cases independently, improve my understanding of the code, and rely less on AI for implementation.*

Full conversation exports/links are in [`prompts/`](prompts/).
