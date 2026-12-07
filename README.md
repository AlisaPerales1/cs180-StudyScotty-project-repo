# StudyScotty

[![Tests](https://github.com/AlisaPerales1/cs180-StudyScotty-project-repo/actions/workflows/tests.yml/badge.svg)](https://github.com/AlisaPerales1/cs180-StudyScotty-project-repo/actions/workflows/tests.yml)

A mobile app for UCR students to find study spots on campus, see how busy they
are right now, and join study sessions with classmates.

Built for CS 180 with React Native (Expo) and Django REST Framework.

- [Features](#features)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Testing](#testing)
- [Documentation](#documentation)
- [Known limitations](#known-limitations)
- [Contributing](#contributing)

## Features

| Feature | What it does |
| --- | --- |
| **Discover map** | Campus map with a pin for every study spot, colored by how busy it is right now; filters for quiet, outlets, Wi-Fi, indoor, and group-friendly spots. |
| **Spot pages** | Details, live busyness, photos, opening hours, ratings and reviews, and upcoming study sessions. |
| **Busyness check-ins** | Report Empty, Some seats, or Packed while you're at a spot (GPS-verified within 100 m); reports expire after an hour. |
| **Geotagged photos** | Take a photo at a spot; it's tagged with where it was taken and only accepted within 100 m of the spot. |
| **Favorites and reminders** | Save spots and get a local notification before a favorite opens. |
| **Study Circles** | Host, browse, join, and leave study sessions; see what's happening now and coming up. |
| **Reporting and moderation** | Report users or sessions; staff review reports, suspend or ban accounts, and cancel sessions. |
| **Accounts** | UCR email signup and login with JWT authentication and an editable profile. |

Step-by-step instructions for each feature are in the
[feature guide](docs/features.md).

## Tech stack

| Layer | Technology |
| --- | --- |
| Mobile | React Native 0.88, Expo SDK 58, Expo Router, React Native Maps |
| Device | Expo Location (check-ins, photo geotags), Expo Camera (photos), Expo Notifications (reminders) |
| API | Python, Django 5.2, Django REST Framework, Simple JWT |
| Database | SQLite for local development; PostgreSQL via `DATABASE_URL` for deployment |
| Testing | Django test runner, Jest with React Native Testing Library, GitHub Actions |

## Repository layout

```text
backend/                Django project
  config/               settings and root URLs
  accounts/             custom user model, signup/login, profiles
  spots/                spots, photos, hours, reviews, favorites, busyness
  study_sessions/       Study Circles: sessions and RSVPs
  moderation/           abuse reports and account actions
  common/               health check and shared GPS proximity check
mobile/                 Expo app
  src/app/              screens (Expo Router: one file per route)
  src/components/       shared UI components
  src/api/              API clients for each backend feature
  src/lib/              app logic (busyness, hours, proximity, sessions, ...)
docs/                   API contract, database design, feature guide, test catalog
scripts/                test catalog and CI summary scripts
.github/workflows/      GitHub Actions test workflow
```

## Getting started

### Prerequisites

- Python 3.12 or newer
- Node.js 22.13 or newer
- Expo Go (SDK 58) on your phone, or an iOS simulator / Android emulator

### 1. Start the backend

```sh
cd backend
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
cp .env.example .env               # edit instead if .env already exists
python manage.py migrate
python manage.py createsuperuser   # staff account: used for the Admin tab and demo data
python manage.py seed_demo_spots   # 8 UCR study spots for the map
python manage.py runserver 0.0.0.0:8000
```

Check it's running at `http://localhost:8000/api/v1/health/`. Django admin is
at `http://localhost:8000/admin/`.

### 2. Start the mobile app

In a second terminal:

```sh
cd mobile
npm ci
cp .env.example .env
npm start
```

Scan the QR code with Expo Go, or press `i` / `a` for a simulator. `npm run
web` opens a browser preview (the map is replaced by a list there).

### 3. Use a physical phone

1. Connect the phone and computer to the same Wi-Fi network.
2. Find your computer's LAN IP (macOS: `ipconfig getifaddr en0`).
3. In `mobile/.env`, set `EXPO_PUBLIC_API_URL=http://YOUR_LAN_IP:8000/api/v1`.
4. In `backend/.env`, add the same IP to `DJANGO_ALLOWED_HOSTS`.
5. Restart Django (`runserver 0.0.0.0:8000`) and Expo (`npx expo start -c`).
6. Open `http://YOUR_LAN_IP:8000/api/v1/health/` in the phone's browser. If it
   doesn't load, check your firewall and whether the Wi-Fi isolates devices.

If login fails with "Fetch request has been canceled", the app can't reach the
backend: your LAN IP has probably changed, so repeat steps 2–5.

## Configuration

Both apps read a `.env` file (never commit it). Copy `.env.example` to start.

**`backend/.env`**

| Variable | Purpose |
| --- | --- |
| `DJANGO_DEBUG` | `true` for local development. Also needed to serve uploaded photos and to seed demo spots. |
| `DJANGO_SECRET_KEY` | Required when debug is off; use a unique random value for deployment. |
| `DJANGO_ALLOWED_HOSTS` | Comma-separated hosts, including your LAN IP for phone testing. |
| `DATABASE_URL` | Blank for SQLite; a PostgreSQL URL for deployment. |
| `CORS_ALLOWED_ORIGINS` | Browser origins allowed to call the API (web preview only). |
| `GOOGLE_WEB_CLIENT_ID` | Optional; only for the retained Google sign-in routes. |

**`mobile/.env`**

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Backend base URL, ending in `/api/v1`. |
| `EXPO_PUBLIC_SIMULATE_CHECKIN_LOCATION` | `true` to pretend you're at the spot for check-ins and photos (development builds only). |

Restart Expo after changing `mobile/.env`.

## Testing

The project has **358 automated tests**: 174 backend and 184 mobile.

- **Browse every test case:** the [test catalog](docs/testing.md) lists each
  test by feature, with a link to its code.
- **See the latest results:** the [Actions tab](https://github.com/AlisaPerales1/cs180-StudyScotty-project-repo/actions/workflows/tests.yml)
  runs all tests on every push and pull request. Open a run to see a pass/fail
  table for every test file and test, with failures listed first.

Run them locally:

```sh
# backend/, with the virtual environment active
python manage.py test                       # add -v 2 to list each test
python manage.py check
python manage.py makemigrations --check --dry-run

# mobile/
npm test                                    # add -- --verbose to list each test
npm run lint
npm run typecheck
```

| Suite | Covers |
| --- | --- |
| Backend | API endpoints, permissions, validation, the database schema and constraints, GPS proximity, moderation rules |
| Mobile | Screens (rendered with mocked APIs), API clients, components, and app logic such as hours and busyness |

After adding or renaming tests, regenerate the catalog with `python3
scripts/test_catalog.py`; CI fails if it is out of date.

## Documentation

| Document | Contents |
| --- | --- |
| [Feature guide](docs/features.md) | How each feature works and how to test it in the app |
| [API contract](docs/api-contract.md) | Every endpoint: requests, responses, errors, and permissions |
| [Database design](docs/database.md) | Tables, constraints, deletion rules, and pending decisions |
| [Test catalog](docs/testing.md) | Every test case, linked to its code |
| [ERD source](docs/erd.dbml) | Entity relationship diagram (DBML) |
| [AGENTS.md](AGENTS.md) | Team conventions and decisions still to resolve |

<img width="5666" height="4571" alt="StudyScotty entity relationship diagram" src="https://github.com/user-attachments/assets/1ba78a10-76cd-4b30-b013-21eb759a2b16" />

## Known limitations

- **Session check-in** for Study Circles is not built yet. An early draft is in
  git history: `git show 962ec76:week8skeleton.py`.
- **Adding new spots** from the app is not built; spots come from
  `seed_demo_spots` or Django admin. Early drafts of the screen and its
  nearby-duplicate check: `git show 962ec76:week6skeletion.py` and
  `git show 962ec76:week6backend`.
- **Opening hours** for the Student Success Center, UTLF, and Costo Hall are
  estimated (UCR posts none); library and HUB hours come from UCR's sites.
- **Photos** are served by Django only in debug mode; deployment needs a file
  host.
- **Google sign-in** is disabled in Expo Go; it needs a development build.
- **Email ownership** is not verified at signup.
- **Access tokens** expire after five minutes and are not refreshed
  automatically; you're returned to login.
- `npm run typecheck` reports 5 existing errors in the Google sign-in files.

## Contributing

1. Branch from `main` (for example `yourname-feature`).
2. Keep changes scoped to one feature. Include migrations for model changes.
3. Update [docs/api-contract.md](docs/api-contract.md) and
   [docs/database.md](docs/database.md) when you change the API or schema.
4. Run the backend and mobile checks above, and regenerate the test catalog if
   tests changed.
5. Open a pull request. Record undecided team questions as proposals in the PR
   rather than treating them as settled.

Never commit `.env` files or secrets.
