# Feature guide

How each part of StudyScotty works in the app, and what to know when testing
it. For setup, see the [README](../README.md). For the API behind each feature,
see the [API contract](api-contract.md).

- [Accounts](#accounts)
- [Discover map](#discover-map)
- [Spot pages](#spot-pages)
- [Geotagged spot photos](#geotagged-spot-photos)
- [Favorites, check-ins, and opening reminders](#favorites-check-ins-and-opening-reminders)
- [Study Circles](#study-circles)
- [Reporting and moderation](#reporting-and-moderation)

## Accounts

Sign up with a username, UCR email, and strong password, then log in. Signup
does not verify email ownership; that policy is still pending. **Profile**
loads and saves your real account, checks backend health (with a retry), and
provides logout.

Access tokens expire after five minutes. Automatic refresh is deferred: a
protected request with an expired token clears credentials and returns to
login. Native tokens use SecureStore; browser tokens reset on reload. Migration
`accounts.0004` stops if existing nonblank emails collide case-insensitively;
resolve those accounts before retrying (see [database notes](database.md)).

`npm start` targets Expo Go. Google Sign-In and account-linking entry points
are disabled but kept for a follow-up: they need the native plugin, iOS client
configuration, and a development build. The backend Google routes use the
optional `GOOGLE_WEB_CLIENT_ID`; password signup and login need no Google
credentials. No OAuth client secrets belong in the mobile app.

## Discover map

**Discover** shows the UCR campus map with a pin for every spot in the
backend, colored by how busy it is right now:

| Pin | Meaning |
| --- | --- |
| Green | Empty |
| Amber | Some seats |
| Red | Packed |
| Gray | Unknown (no check-in in the last hour) |

Filter chips (Quiet, Outlets, Wi-Fi, Indoor, Group-friendly) narrow both the
map and the list below it. Tap a pin, then its label, or tap a list row to
open the spot. Pins refresh each time you return to Discover.

The map is empty until the database has spots. Run `python manage.py
seed_demo_spots` from `backend/` after migrations and creating a staff account
(and again after pulling, if you seeded before). It creates 8 geotagged UCR
spots (IDs 1–7 and 9) with descriptions, features, and opening hours. Use
`--creator YOUR_USERNAME` to choose the owner. The command requires debug mode,
never overwrites values that are already set (it only fills in missing
features and hours), and refuses conflicting spot IDs. Coordinates are
approximate.

| Spot | Opening hours |
| --- | --- |
| Rivera Library, Orbach Science Library | Mon–Thu 7:30 a.m.–midnight, Fri 7:30 a.m.–6 p.m., Sat 9 a.m.–5 p.m., Sun 1–9 p.m. ([UCR Library](https://library.ucr.edu/hours), Fall 2026) |
| Highlander Union Building (HUB) | Daily 8 a.m.–11 p.m. ([HUB FAQ](https://highlanderunionbuilding.ucr.edu/faq), academic year) |
| Student Success Center, UTLF, Costo Hall Lounge | Mon–Fri 7 a.m.–10 p.m. (estimated; no posted hours) |
| Bell Tower Lawn, Surge Building Courtyard | Open 24 hours (outdoor) |

Change hours in Django admin; re-running the seed keeps them.

The web preview shows the list but not the native map.

## Spot pages

A spot page shows the spot's details, current busyness with a check-in button,
favorites and opening reminders, photos, upcoming study sessions, opening
hours, and a link to its reviews. Each section loads separately, so one failing
does not hide the others.

## Geotagged spot photos

Each spot page has a **Photos** strip. Tap **Add a photo** to open the camera.
The photo is tagged with where your phone was when you took it, and it can only
be uploaded from within 100 m of the spot (the server re-checks this). Add an
optional caption, then **Upload photo**. Each photo shows who took it, when,
and how far from the spot's pin. You can delete your own photos; staff can
delete any.

Photos are saved in `backend/media/` (ignored by git) and served by Django only
while `DJANGO_DEBUG=true`; a deployed server needs a separate file host. The
camera needs a real phone (simulators have no camera). To test away from
campus, see `EXPO_PUBLIC_SIMULATE_CHECKIN_LOCATION` below.

## Favorites, check-ins, and opening reminders

All three need a running backend with spots, and are saved to your account.

- **Favorites:** tap **Save** on a spot. Saved spots appear under **Profile →
  Favorite spots**, which refreshes whenever you return to Profile.
- **Busyness check-ins:** tap **Check in here** and pick Empty, Some seats, or
  Packed. You must be within 100 m of the spot (up to 50 m of GPS error is
  forgiven); the server re-checks this. Reports expire after one hour, and the
  spot page and map pins show the latest current report. To test away from
  campus, set `EXPO_PUBLIC_SIMULATE_CHECKIN_LOCATION=true` in `mobile/.env` and
  restart Expo to use the spot's own coordinates instead of GPS (development
  builds only; it also applies to photos).
- **Opening reminders:** turn on **Opening reminder** to get a local
  notification 15 minutes before the spot opens each week. This works only in
  the iOS/Android app and only for spots with a weekly schedule: every seeded
  indoor spot has one. Outdoor spots are open 24 hours, so they have no opening
  to remind you about. Turning a reminder on also saves the spot to favorites.

The account's reminder setting is the source of truth. Opening a spot schedules
a missing reminder on this phone (without a permission prompt) or cancels one
the account no longer wants; if notifications are off, the spot page says so.
Logging out from Profile cancels all reminders on the phone. Known gap: being
signed out automatically when the access token expires does not cancel them.

## Study Circles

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

A session shows as happening now from its start time until its end time, and
drops off the lists once it ends. Statuses update whenever someone uses Study
Circles; there is no background job. The hosting limit and host-counts-toward-
group-size rules are proposed for team review (see "Study Circles" in the
[API contract](api-contract.md)). Session check-in is not built yet.

## Reporting and moderation

- **Report a user:** **Profile → Report a user**, search for a real username,
  enter a reason and optional context, then submit.
- **Report a session:** open it from **Study Circles** and tap **Report
  session** (not shown for your own or cancelled sessions).

The signed-in account is always the reporter. Reports and decisions persist
across restarts, never trigger punishment automatically, and report counts are
not confirmed violations.

The **Admin** tab appears for staff accounts. Create one with `python manage.py
createsuperuser`, or grant `is_staff` in Django admin, then sign in with its
email and password. Ordinary accounts cannot read reports or moderate, even
through direct API calls.

**Admin → View user and session reports** lists reports with details,
submitted/received counts, status and type filters, and paging. For a pending
report, enter a review reason and dismiss it or resolve it without restriction.
For user reports you can also suspend (1 hour, 24 hours, 7 days) or ban after
confirming; the report links to the account action. For upcoming or
in-progress session reports you can cancel the session after confirming; the
session, reports, and attendance records are kept, and the session page shows
that a moderator cancelled it. Account search and standalone
suspend/ban/restore use real records. Reviewed reports cannot be reviewed
again; refresh after a concurrent review conflict.
