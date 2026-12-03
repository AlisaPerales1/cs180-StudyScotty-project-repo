# StudyScotty

Mobile app for UCR students to discover and share study spots and organize study sessions.

## Stack

- Mobile: JavaScript, React Native, Expo SDK 57, Expo Router, React Native Maps.
- Device modules: Expo Location, Camera, and Notifications (installed; feature flows pending).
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
campus map. Profile loads/saves your real account and provides logout; spots,
favorites, study circles, and Admin demo still use their existing mock adapters.
Profile also checks backend health and offers retry.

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

The **Admin demo** tab provides mock account search, suspension (1 hour, 24 hours, or 7 days), banning, and restoration with confirmation. Select a sample account, enter a reason, and confirm an action to see its status update. Data is in memory and resets on app reload. The tab is visible for demo purposes; authenticated staff access and backend integration are pending. Mock moderation lives in `mobile/src/api/moderation.js`.

For the mock reporting flow, open **Profile → Report a user · Demo**, or **Study Circles → Report session**. Reporting as sample user `scotty`, enter a required reason and optional context, then submit. Open **Admin demo → View user and session reports** to see submitted/received counts, filter by target type and pending/reviewed/dismissed status, and open report details. Submitting a report does not change session availability or account access. New submissions appear immediately in the shared in-memory list and reset on app reload.

For pending session reports, admins can enter a review reason and dismiss the report or confirm session cancellation. Cancellation marks the report reviewed and preserves the session, cancellation actor/time/reason, and all reports. Other reports remain pending. Study Circles shows the cancellation immediately. Submitted counts include both types; received counts include direct user reports only. RSVP/check-in/reminder integration is not implemented. All review/cancellation behavior is provisional mock UI policy; direct user targets and backend API/schema decisions still require agreement because the backend currently uses session-based abuse reports.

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
