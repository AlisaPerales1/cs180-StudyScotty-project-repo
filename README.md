# StudyScotty

Mobile app for UCR students to discover and share study spots and organize study sessions.

## Stack

- Mobile: JavaScript, React Native, Expo SDK 57, Expo Router, React Native Maps.
- Device modules: Expo Location (busyness check-ins), Expo Notifications (local opening reminders), and Expo Camera (installed; photo flow pending).
- API: Python, Django 5.2, Django REST Framework.
- Database: SQLite locally; PostgreSQL via `DATABASE_URL` for deployment.

## Prerequisites

Use Node.js 22.13 or newer and Python 3.12 or newer. The scaffold was verified with Node 22 and Python 3.13. Install Expo Go with support for SDK 57 on your phone.

## Backend

From the repository root:

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver 0.0.0.0:8000
```

If `.env` already exists, edit it instead of overwriting it. Windows users can activate the environment with `.venv\Scripts\activate`.

- Health check: `http://localhost:8000/api/v1/health/`
- Django admin: `http://localhost:8000/admin/`

Feature apps live in `accounts/`, `spots/`, `study_sessions/`, and `moderation/`. Shared API utilities live in `common/`; Django configuration lives in `config/`.

## Mobile

In another terminal, from the repository root:

```sh
cd mobile
npm ci
cp .env.example .env
npm start
```

Scan the QR code with Expo Go, or use `npm run ios` / `npm run android` with a simulator or emulator. `npm run web` provides a browser preview; the native map has a browser fallback.

Sign up with a username, UCR email, and strong password, then log in. Signup does
not verify email ownership; that policy is still pending. Discover shows a UCR
campus map with a pin for every spot from the backend, colored by how busy it
is right now (green empty, amber some seats, red packed, gray unknown), feature
filters (Quiet, Outlets, Wi-Fi, Indoor, Group-friendly), and a list of the same
spots; tap a pin's label or a list row to open the spot. Pins refresh each time
you return to Discover. Profile loads/saves your real
account and provides logout. Spot details, favorites (including the
opening-reminder setting), and busyness check-ins use the real backend. Study Circles lets you
host, browse, join, and leave real study sessions; reporting and Admin use
authenticated backend APIs.
Profile also checks backend health and offers retry.

The map is empty until the database has spots. Run `python manage.py
seed_demo_spots` from `backend/` after migrations and staff-account setup (and
again after pulling, if you seeded before). It creates the 11 geotagged UCR
spots (IDs 1–11) with descriptions and features. Use `--creator YOUR_USERNAME`
to choose an existing active owner explicitly. The command requires debug mode,
never overwrites values that are already set (it only fills in missing
features), and refuses conflicting spot IDs. Coordinates are approximate, and
opening hours are left unknown because no real schedules have been collected.

### Geotagged spot photos

Each spot page has a **Photos** strip. Tap **Add a photo** to open the camera;
the photo is tagged with where your phone was when you took it, and it can
only be uploaded from within 100 m of the spot (the server re-checks this).
Add an optional caption, then **Upload photo**. Each photo shows who took it,
when, and how far from the spot's pin. You can delete your own photos; staff
can delete any. `EXPO_PUBLIC_SIMULATE_CHECKIN_LOCATION=true` also applies here
for testing away from campus.

Photos are saved in `backend/media/` (ignored by git) and served by Django only
while `DJANGO_DEBUG=true`. A deployed server needs a separate file host. The
camera works in Expo Go on a phone; simulators have no real camera.

### Favorites, check-ins, and opening reminders

Open a spot from **Discover** to use these. All three need a running backend
with the demo spots seeded, and are saved to your account.

- **Favorites:** tap **Save** on a spot. Saved spots appear under **Profile →
  Favorite spots**, which refreshes whenever you return to Profile.
- **Busyness check-ins:** tap **Check in here** and pick Empty, Some seats, or
  Packed. You must be within 100 m of the spot (up to 50 m of GPS error is
  forgiven); the server re-checks this. Reports expire after one hour, and the
  card shows the latest current report. To test away from campus, set
  `EXPO_PUBLIC_SIMULATE_CHECKIN_LOCATION=true` in `mobile/.env` and restart
  Expo to use the spot's own coordinates instead of GPS. It only applies in dev
  mode (`__DEV__`) and is ignored in release builds.
- **Opening reminders:** turn on **Opening reminder** to get a local
  notification 15 minutes before the spot opens each week. This works only in
  the iOS/Android app (not the web preview) and only for spots with a weekly
  schedule. The seeded spots have no hours yet, so reminders stay unavailable
  until a spot's hours are entered (for example in Django admin). Turning a reminder on also saves the spot to favorites.

The account's reminder setting is the source of truth. Opening a spot schedules
a missing reminder on this phone (without a permission prompt) or cancels one
the account no longer wants; if notifications are off on this phone, the spot
page says so. Logging out from Profile cancels all reminders on the phone.
Known gap: being signed out automatically when the access token expires does
not cancel them, so they remain until the next account opens those spots.

### Study Circles

The **Study Circles** tab shows sessions **Happening now** and **Upcoming**;
**My sessions** narrows it to the ones you host or are going to. Each spot page
also lists its sessions under **Study sessions here**.

- **Host:** tap **Host a session** (or **Host a session here** on a spot), pick
  the spot, type a course code such as `CS 180`, and choose when it starts (now
  or up to 2 hours from now), how long it lasts (30 minutes to 2 hours), and the
  group size. Group size includes you. You can host one upcoming or in-progress
  session at a time.
- **Join or leave:** open a session to see who's going, then tap **Join
  session** or **Leave session**. Full sessions say so. You can rejoin while
  there is room.
- **Cancel:** the host can cancel from the session page after confirming. The
  session disappears from the lists; its page shows it as cancelled.

A session is shown as happening now from its start time until its end time, and
drops off the lists once it ends. Statuses update whenever someone uses Study
Circles; there is no background job. The rules (hosting limit, host counts
toward the group size) are proposed for team review; see "Study Circles" in
`docs/api-contract.md`. Session check-in is not part of this feature yet.

`npm start` explicitly targets Expo Go. Google Sign-In/linking entry points are
disabled while preserving their implementation for a follow-up: native plugin,
iOS/client configuration, and a development build are still required. The backend
Google routes use optional `GOOGLE_WEB_CLIENT_ID`; password signup/login does not
need Google credentials. No OAuth client secrets belong in the mobile app.

Access tokens expire after five minutes. Automatic refresh is deferred; a protected
API request with an expired token clears credentials and returns to login. Native
tokens use SecureStore; browser tokens reset on reload. Migration `0004` stops if
existing nonblank emails collide case-insensitively; resolve those accounts
explicitly before retrying migrations (see [database notes](docs/database.md)).

The **Admin** tab is available to staff accounts. Create an admin with `python manage.py createsuperuser` from `backend/`, or have an existing administrator grant `is_staff` through Django admin. Sign in with that account's email and password. Ordinary accounts cannot read report logs or perform moderation, even through direct API calls.

For reporting, open **Profile → Report a user**, search/select a real username, enter a reason and optional context, then submit. To report a session, open it from **Study Circles** and tap **Report session** (not shown for your own or cancelled sessions). The authenticated account is always the reporter. Reports and decisions persist across app/server restarts.

Open **Admin → View user and session reports** to inspect details, submitted/received counts, status/type filters, and additional pages. For any pending report, enter a review reason and dismiss it or resolve without restriction. For user reports, suspend (1 hour, 24 hours, 7 days) or ban with confirmation; the report links to its account audit action. For upcoming/in-progress session reports, confirm cancellation. Cancellation preserves the session, reports, and attendance records; actor, time, and full reason remain in the report log. The cancelled session drops off the Study Circles lists, and its page shows that a moderator cancelled it. Account search and standalone suspend/ban/restore also use real records. Reviewed reports cannot be reviewed again; refresh after a concurrent review conflict.

Run `python manage.py migrate` before using reporting. The new user-target/report-audit schema and policies are documented for PR review in `docs/database.md` and `docs/api-contract.md`. Reports never automatically trigger punishment, and report counts are not confirmed violations. RSVP/check-in/reminder cancellation integration and automatic restrictions remain outside this feature.

### Connect a physical phone

1. Connect the phone and computer to the same Wi-Fi network.
2. Set `EXPO_PUBLIC_API_URL` in `mobile/.env` to `http://YOUR_COMPUTER_LAN_IP:8000/api/v1`.
3. Add that IP to the comma-separated `DJANGO_ALLOWED_HOSTS` in `backend/.env`.
4. Start Django with `runserver 0.0.0.0:8000`, then restart Expo after changing environment variables.
5. Open `http://YOUR_COMPUTER_LAN_IP:8000/api/v1/health/` in the phone's browser to check connectivity. If it fails, check firewall access and Wi-Fi client isolation.

## Checks

From `backend/`, with the environment activated:

```sh
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test
```

From `mobile/`:

```sh
npm run lint
npm run typecheck
npm test -- --runInBand
npm run check
```

## Project documents

- [Agent guidance](AGENTS.md)
- [API contract and pending decisions](docs/api-contract.md)
- [Database architecture and connection setup](docs/database.md)
- [Source database ERD](docs/erd.dbml)
- ERD:
<img width="5666" height="4571" alt="image" src="https://github.com/user-attachments/assets/1ba78a10-76cd-4b30-b013-21eb759a2b16" />


The backend models and migrations implement all 15 ERD tables. Run `python manage.py migrate` from `backend/` to create or update the configured database. A blank `DATABASE_URL` uses SQLite; set a PostgreSQL URL in `backend/.env` to connect to a provisioned server. See the database architecture document for constraints, deletion policies, and remaining feature logic.
