# Database architecture

## Implemented schema

The backend implements the 15 domain tables in the supplied [ERD](erd.dbml), plus account moderation action history and Google identity tables (17 total). Django models and migrations are the executable schema. DBML names are conceptual; Django uses app-prefixed table names such as `spots_spot`.

| App | Models | Main relationships |
| --- | --- | --- |
| accounts | User, UserProfile, Course, UserCourse, GoogleIdentity | One profile and Google identity per user; unique user/course membership |
| spots | Spot, SpotPhoto, OpeningHours, Review, Favorite, BusynessReport | Spot creator, photo uploader, review author, favorites, and busyness reporter |
| study_sessions | StudySession, RSVP, SessionCheckIn | Session creator/spot/course; unique session/user RSVP; optional check-in busyness report |
| moderation | AbuseReport, SessionCreationRestriction, AccountModerationAction | User/session reports, reporters/reviewers, creation restrictions, and report-linked account history |

All relationships to users use `settings.AUTH_USER_MODEL`. Django's built-in auth, group, permission, admin, and login-session tables also exist. They are omitted from the ERD.

`User` retains `AbstractUser`. Mobile login uses email/password; admin and development basic authentication still use username/password. Email is required by model/admin validation. Migration `0004_unique_login_email` adds a unique index on `Lower(email)` for nonblank emails, preventing concurrent/case-variant duplicates. Signup trims and lowercases email and enforces `@ucr.edu`; domain validation is not ownership verification. Legacy blank emails remain allowed at the database level so existing users and developer fixtures are not rewritten. Existing users are not rewritten or automatically verified. Passwords use Django hashing. Profiles are explicit one-to-one records; creating a user does not automatically create a profile. The profile API reads a missing profile as empty study preferences and creates the row on a valid preferences update. Profile updates do not change the schema.

Optional text uses empty strings following Django conventions, including inherited first/last names, descriptions, storage keys, comments, and cancellation reasons. Unknown noise and amenity values remain SQL NULL, as in the ERD. Photos are storage references: `storage_key` is the file name in Django's default storage (`MEDIA_ROOT` in development). See "Geotagged spot photos" below.

`UserProfile.study_preferences` also stores the profile bio/description used
by the frontend. It is optional plain text stored as an empty string when
cleared; there are no separate bio/description columns or new migrations.
Profile GET/PATCH uses the existing field, preserving the agreed schema.

## Database connection and setup

The connection is configured by `config/database.py`, used by `config/settings.py`, and reads `DATABASE_URL` from the environment or `backend/.env`. Blank/unset URLs select `backend/db.sqlite3`. Local environment files and the SQLite database are ignored by Git.

From `backend/`:

```sh
source .venv/bin/activate
python -m pip install -r requirements.txt
# First-time setup only; preserve your existing .env if already present:
cp .env.example .env
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver 0.0.0.0:8000
```

For PostgreSQL, provision a database and set this in `backend/.env`, replacing the example values:

```dotenv
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/studyscotty?sslmode=require
```

Use the SSL configuration required by your provider, then run the same migrations. The PostgreSQL driver is already in `requirements.txt`. Persistent connections use a 600-second maximum age outside debug mode and health checks on reuse. Set a private secret, `DJANGO_DEBUG=false`, and explicit hosts for deployment. Never commit connection credentials.

`GET /api/v1/health/` checks the configured database with `SELECT 1`. A PostgreSQL URL selects that server; it does not provision it or copy existing SQLite data.

## Database constraints

- Unique username and course code; one profile per user; unique user/course, user/favorite-spot, spot/review-author, and session/RSVP-user pairs.
- One review per user per spot (`unique_spot_review_author`, migration `spots.0002`). A repeat review through the API replaces the existing one. The migration first deletes older duplicates, keeping each user's most recently updated review per spot; reversing it drops the constraint but cannot restore deleted duplicates.
- Latitude between -90 and 90; longitude between -180 and 180; review ratings between 1 and 5.
- Enumerated noise, hours, busyness, session, RSVP, check-in, and abuse-report values are enforced by database checks as well as model choices.
- Opening weekdays are 0=Monday through 6=Sunday. Same-day intervals must end after opening; next-day intervals end at or before the opening clock time. Equal clock times plus `closes_next_day=true` represents 24 hours. Multiple intervals per weekday are allowed; overlap detection and holiday exceptions are not implemented.
- Session capacity is positive; session end follows start and is at most two hours later.
- Busyness expiry follows report time. Reports expire one hour after `reported_at` (team decision). The model has no default, so `expires_at` must be supplied; the busyness endpoint sets it (`BUSYNESS_REPORT_LIFETIME` in `spots/services.py`).
- Restriction end follows start. Reviewer/time and restriction-lifter/time fields must be filled or empty together.
- IANA spot timezone validation runs during model validation. With `USE_TZ=true`, Django date/time fields represent timezone-aware instants; opening-hour `time` values are local wall-clock times in the spot timezone.

Composite indexes cover spot/report time, session spot/start, course/start, and creator/status. Django also indexes foreign keys.

## Deletion policy selected for this implementation

These are conservative implementation defaults for PR review; the source ERD did not specify deletion behavior.

- UserProfile and UserCourse cascade with their user. UserCourse also cascades with its course.
- Spot creator, photo uploader, review author, busyness reporter, session creator, RSVP user, and check-in user use PROTECT. Referenced users cannot be deleted until their dependent records are deliberately handled.
- Photos, opening hours, reviews, favorites, and busyness reports cascade with their spot; favorites also cascade with their user.
- A StudySession protects its spot and course. RSVPs and check-ins cascade with their session.
- A check-in protects its linked BusynessReport, preventing removal of an attached report.
- Abuse reports protect their target session or user, reporter, and reviewer. Report-linked account actions also protect the report. SessionCreationRestriction protects its user and lifting admin. This preserves moderation records.

Use account deactivation instead of casually deleting users with history. There is no automatic retention/deletion job.

## Account moderation states and history

`moderation.AccountModerationAction` adds an audit table for admin account
actions. This schema addition is subject to PR review. It is separate from abuse
reports and from `SessionCreationRestriction`; no report is required to act.

| Field | Rules |
| --- | --- |
| `user` | Required target user FK, PROTECT. |
| `performed_by` | Required acting admin FK, PROTECT. Assigned by the service from the authenticated caller. |
| `action` | Required choice: `suspend`, `ban`, or `restore`. |
| `reason` | Required nonblank text for suspend/ban; optional for restore (empty string). API trims and validates strings. |
| `ends_at` | Required and strictly after `created_at` for suspend; SQL NULL for ban/restore. |
| `created_at` | Required timezone-aware action instant, server-assigned. |
| `source_report` | Optional PROTECT FK to AbuseReport; set by report review for user suspensions/bans, null for standalone actions and legacy rows. |

Database checks enforce the action/expiry combination and nonempty reasons for
restrictive actions. Whitespace trimming and admin authorization are service/API
rules. Both FKs preserve history by protecting referenced users from deletion.
An index on `(user, -created_at, -id)` supports latest-action lookup.

State is derived from the newest action, ordered by `created_at` then `id`:
no action or restore means active; ban means banned; suspend means suspended
only while `now < ends_at`. Expiry never reveals an earlier restriction. History
is appended by the service and cannot be added, changed, or deleted in Django
admin; direct SQL/ORM writes remain privileged operations, not database-enforced
immutability. A replacement suspension appends a new action. Duplicate ban,
restore of an active account, and suspension with an unchanged effective expiry
are no-ops without new rows for standalone actions. A report review always appends its own linked action, even if the same restriction is already in effect; re-reviewing a report is rejected. Suspend of a banned account is rejected.

`User.is_active` is intentionally independent: moderation actions never change
it, and restoration cannot undo an unrelated manual disabling. Protected API
requests require both that flag and an effective active moderation state.
`is_staff` grants admin action access; developers provision it out of band.
The service rejects actions against the caller, staff users, and superusers.

The service locks the target user inside a transaction before checking/writing
state, serializing actions on PostgreSQL. SQLite does not implement row-level
`SELECT FOR UPDATE`; concurrent writes can encounter SQLite lock errors.
No scheduled expiration job is needed. These actions leave sessions, RSVPs,
content, and session-creation restrictions unchanged; automatic session
cancellation and related lifecycle policy remain unresolved.

Apply the new table with `python manage.py migrate` from `backend/`.

## Persistent abuse reports (report-system PR)

These schema extensions and behavior choices are submitted for PR review; they do not settle the unrelated session lifecycle/RSVP decisions. Migration `moderation.0003` preserves existing session reports, review fields, and account history, then adds nullable user targets and optional audit linkage. Legacy reviews retain blank action/note fields and null report linkage.

`AbuseReport` targets **exactly one** of `session` and `target_user`, enforced by `abuse_exactly_one_target`. Both nullable FKs use PROTECT. `reporter` is required and assigned from authenticated credentials. `reason` is required (100 characters); `details` is optional (API maximum 2000). User self-reports are rejected by the API. Session reports accept existing non-cancelled sessions, including past sessions for retrospective incidents. Duplicate submissions are separate reports, with no automatic punishment or raw-count threshold.

Reports start `pending`. Staff may transition once to `dismissed` (dismiss) or `reviewed` (resolve without restriction, suspend, ban, or cancel_session). A required review note (API maximum 2000), `review_action`, `reviewed_by`, and `reviewed_at` record the decision. Reviewer/time pairing and status checks remain enforced in the database. Old review records need not have an action/note; new review metadata is service-enforced. Report logs and account history are read-only in Django admin. No report delete/update endpoint or automatic retention job exists.

Report review locks the report row and commits the decision and side effect in one transaction. A concurrent/duplicate review returns 409. Account restrictions reuse target-user locking and permission/expiry rules; their `source_report` must target the same user. Staff and superusers cannot be punished through reports. A user report may still be dismissed or resolved without punishment.

Session cancellation locks the target session and permits only `upcoming`/`in_progress` → `cancelled`. It stores the code `admin_report` in the existing short `cancellation_reason`; the full reason, acting admin, time, and target remain on the reviewed report. Sessions, other pending reports, RSVPs, and check-ins are preserved. The Study Circles join/leave/cancel APIs reject cancelled sessions; session check-in and reminder cancellation integration remain separate work. Cancellation does not suspend the host. Read-only target listings use real users/sessions; ordinary users see usernames only, while staff account search includes email, moderation state, and counts across all report statuses. Session reports count as submitted but do not count as received user reports against a host.

PostgreSQL row locks serialize competing reviews and session/account changes. SQLite has no row locks and may return a database-locked error under simultaneous writes; no PostgreSQL concurrency guarantee is claimed for SQLite.

## Study Circles (study-sessions PR)

Proposed for PR review; no schema change or migration. The API is in
`docs/api-contract.md` ("Study Circles").

- **Lifecycle:** `status` follows the clock (`upcoming` → `in_progress` at
  `starts_at` → `completed` at `ends_at`). `sync_session_statuses()` in
  `study_sessions/services.py` applies these with two bulk updates whenever a
  Study Circles route runs; there is still no background job, so stored
  statuses can lag until the next request. Moderator listings read the stored
  value. `cancelled` comes from the host (`cancellation_reason`
  `host_cancelled`) or a moderator (`admin_report`). `no_show` is unused.
- **Hosting limit:** one `upcoming`/`in_progress` session per creator; joining
  is not limited. Hosting locks the creator's user row inside the transaction.
  An active, unlifted `SessionCreationRestriction` (`starts_at` ≤ now <
  `ends_at`, `lifted_at` null) blocks hosting.
- **RSVPs and capacity:** creating a session also creates the host's `going`
  RSVP, so the host takes one capacity slot. Joining locks the session row,
  counts `going` RSVPs, and creates or reactivates the user's single RSVP
  (the existing unique session/user constraint). Leaving sets it to
  `cancelled`; the host cannot leave. Cancelling a session keeps all RSVPs.
- **Courses:** hosts type a course code; it is normalized (`cs180` → `CS 180`)
  and `Course` is reused or created with `name` set to the code.

## Geotagged spot photos (spot-map PR)

Migration `spots.0003_spot_photo_geotag` adds nullable `latitude`/`longitude` (decimal 9,6) to `SpotPhoto`, an index on `(spot, created_at)` for newest-first listing, and the check constraint `spot_photo_geotag_valid` (both null, or both in range). Null is only for rows stored before geotagging; the upload endpoint always sets both from the phone's position when the photo was taken.

The upload service checks the file type (JPEG/PNG by its first bytes), the 5 MB limit, and the shared proximity check in `common/proximity.py`, then saves the file as `spot_photos/<spot_id>/<random>.jpg|png` and creates the row; if the row cannot be created, the file is removed. Deleting a photo deletes the row and, after commit, the file. Deleting a spot cascades its photo rows but does not remove the files from storage.

Proposed for PR review: photos must be taken within the check-in radius; JPEG/PNG up to 5 MB; the uploader or staff may delete; image URLs under `/media/` are served without authentication, and only while `DEBUG` is on (a deployment needs a real file host).

## Validation and feature boundaries

`SessionCheckIn.clean()` rejects a linked report whose spot or reporter differs from the session spot or check-in user. Django admin calls model validation. Ordinary `save()`, `objects.create()`, bulk operations, and queryset updates do not automatically run `full_clean()`; future write services must validate and transact linked records together, including locking if they can be edited concurrently. Do not treat this cross-table check as a database constraint.

Some domain models remain storage scaffolds; profile, admin account actions, report submission/review, read-only reporting target sessions, and the spot map list/detail, geotagged spot photos, spot reviews, favorites, busyness reports, and read-only hours have feature endpoints. The shared GPS proximity check is `common/proximity.py`; busyness reports and photo uploads use it, and the endpoint sets `expires_at` one hour after the report. Session check-in authorization/windows, email verification/reset on email changes, local reminder scheduling, no-show expiration, and automatic report-triggered moderation blocks still require feature services. No background process changes session states merely because time passes.

## Decisions still pending

- UCR ownership verification and remediation of blank emails on existing accounts; mobile email login and nonblank case-insensitive email uniqueness are implemented.
- Proposed in the Study Circles PR (confirm in review): the one-active/upcoming-session limit applies to hosting only; the creator takes a capacity slot; clock-driven transitions; leave/rejoin while there is room. See "Study Circles" above.
- Session check-in windows, duplicate check-ins, and no-show behavior.
- Proposed in the spot-map PR: the photo rules in "Geotagged spot photos" above. Still pending: the production photo host.
- Automatic restriction thresholds/duration, moderation retention, and any revisions to the conservative deletion policy.

## Verification

From `backend/`:

```sh
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test
```

Tests exercise database constraints, relationship uniqueness, deletion protection/cascades, linked check-in model validation, and SQLite/PostgreSQL connection URL parsing. Live PostgreSQL verification requires a provisioned server and has not been performed as part of local SQLite setup.

## Authentication integration migrations

`GoogleIdentity` (migration `0003_googleidentity`) has an auto primary key, a
required unique `google_sub` (maximum 255 characters), a required unique one-to-one
`user` FK, and an automatic `created_at`. Deleting a user cascades to its identity;
deleting an identity does not delete the user. Google creation/linking is atomic.
The identity is visible as read-only fields in Django admin; mobile Google
entry points remain deferred until native setup is complete. No profile is
automatically created or marked verified by authentication.

Migration `0004_unique_login_email` first checks existing nonblank emails for
case-insensitive duplicates. It stops with an explicit error rather than merging,
deleting, or rewriting accounts. Resolve duplicate ownership explicitly before
rerunning `python manage.py migrate`; back up deployed data first. The constraint
and GoogleIdentity are schema changes proposed by this PR and require PR review.
The API maps a concurrent email or username collision to a 400 field error.
JWTs are signed credentials, not database rows; automatic token refresh and
server-side logout/revocation are deferred. Moderation restrictions apply to token
issuance and every protected request, independently of the manual `is_active` flag.
