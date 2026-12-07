"""Create the demo study spots shown on the app's campus map (DEBUG only)."""

from datetime import time
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.core.management.color import no_style
from django.db import connection, transaction

from spots.models import OpeningHours, Spot


# Alisa's geotagged UCR spot list (from her early seed_spots.py draft). IDs 1-5
# predate the rest and keep their numbers. IDs 8, 10, and 11 (Bourns Hall
# Atrium, Student Recreation Center Lounge, UCR Botanic Gardens Entrance) were
# dropped from the demo; don't reuse them for other spots, since some local
# databases have them. Coordinates are approximate: verify on site before
# relying on real GPS for check-ins.
DEMO_SPOTS = [
    # (id, name, latitude, longitude, description, noise, outlets, wifi, indoor, group-friendly)
    (1, "Rivera Library", "33.974100", "-117.328200",
     "Main campus library with group study rooms.", "quiet", True, True, True, True),
    (2, "Orbach Science Library", "33.974500", "-117.325600",
     "Quiet science library with lots of seating.", "quiet", True, True, True, False),
    (3, "Student Success Center", "33.975700", "-117.327000",
     "Study tables and tutoring space.", "moderate", True, True, True, True),
    (4, "Bell Tower Lawn", "33.973800", "-117.328100",
     "Outdoor grass area in the center of campus.", "moderate", False, True, False, True),
    (5, "Undergraduate Teaching and Learning Facility (UTLF)", "33.975800", "-117.329400",
     "New instructional building with classrooms and study space.", "moderate", True, True, True, True),
    (6, "Highlander Union Building (HUB)", "33.974800", "-117.328800",
     "Open seating near food and the bookstore.", "loud", True, True, True, True),
    (7, "Costo Hall Lounge", "33.975000", "-117.329000",
     "Lounge seating on the upper floors.", "moderate", True, True, True, True),
    (9, "Surge Building Courtyard", "33.975300", "-117.326200",
     "Shaded courtyard with benches.", "quiet", False, True, False, False),
]

FEATURE_FIELDS = ("description", "noise_level", "has_outlets", "has_wifi", "is_indoor", "is_group_friendly")

MON_THU, FRI, SAT, SUN = (0, 1, 2, 3), (4,), (5,), (6,)  # weekday 0 = Monday
WEEKDAYS, EVERY_DAY = (0, 1, 2, 3, 4), (0, 1, 2, 3, 4, 5, 6)
MIDNIGHT = "00:00"

# Weekly opening hours: (weekdays, opens, closes). A closing time at or before
# the opening time means the spot closes after midnight.
# Libraries: regular Fall 2026 hours from https://library.ucr.edu/hours.
LIBRARY_HOURS = [(MON_THU, "07:30", MIDNIGHT), (FRI, "07:30", "18:00"), (SAT, "09:00", "17:00"), (SUN, "13:00", "21:00")]
# Estimated weekday building hours: these buildings publish no study-space hours.
BUILDING_HOURS = [(WEEKDAYS, "07:00", "22:00")]
DEMO_HOURS = {
    1: LIBRARY_HOURS,
    2: LIBRARY_HOURS,
    3: BUILDING_HOURS,
    5: BUILDING_HOURS,
    # Academic-year hours from https://highlanderunionbuilding.ucr.edu/faq.
    6: [(EVERY_DAY, "08:00", "23:00")],
    7: BUILDING_HOURS,
}
# Outdoor spots (4 Bell Tower Lawn, 9 Surge Building Courtyard) are open all day.
ALWAYS_ACCESSIBLE = {4, 9}


def seed_hours(spot):
    """Give a spot with unknown hours its demo schedule. Returns True if it changed.

    Hours someone already entered (any status other than unknown, or existing
    intervals) are kept.
    """
    if spot.hours_status != Spot.HoursStatus.UNKNOWN or spot.opening_hours.exists():
        return False
    if spot.pk in ALWAYS_ACCESSIBLE:
        spot.hours_status = Spot.HoursStatus.ALWAYS_ACCESSIBLE
    elif spot.pk in DEMO_HOURS:
        spot.hours_status = Spot.HoursStatus.SCHEDULED
        OpeningHours.objects.bulk_create(
            OpeningHours(
                spot=spot, weekday=weekday,
                opens_at=time.fromisoformat(opens), closes_at=time.fromisoformat(closes),
                closes_next_day=closes <= opens,
            )
            for weekdays, opens, closes in DEMO_HOURS[spot.pk]
            for weekday in weekdays
        )
    else:
        return False
    spot.save(update_fields=["hours_status", "updated_at"])
    return True


class Command(BaseCommand):
    help = "Create the demo spots without overwriting existing records (DEBUG only)."

    def add_arguments(self, parser):
        parser.add_argument("--creator", help="Existing creator username; defaults to the first active staff account.")

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Demo spot seeding requires DJANGO_DEBUG=true.")
        users = get_user_model().objects.filter(is_active=True)
        creator = (users.filter(username=options["creator"]).first() if options["creator"]
                   else users.filter(is_staff=True).order_by("pk").first())
        if creator is None:
            raise CommandError("Provide --creator with an existing active username, or create a staff account first.")
        created_count = filled_count = 0
        for spot_id, name, latitude, longitude, *features in DEMO_SPOTS:
            values = dict(zip(FEATURE_FIELDS, features))
            spot = Spot.objects.filter(pk=spot_id).first()
            if spot:
                if (spot.name, spot.latitude, spot.longitude) != (name, Decimal(latitude), Decimal(longitude)):
                    raise CommandError(f"Spot ID {spot_id} belongs to a different location; no changes were saved.")
                # Spots seeded before features or hours existed get them; anything already set is kept.
                missing = [field for field in FEATURE_FIELDS if getattr(spot, field) in (None, "")]
                for field in missing:
                    setattr(spot, field, values[field])
                if missing:
                    spot.save(update_fields=[*missing, "updated_at"])
                if seed_hours(spot) or missing:
                    filled_count += 1
                continue
            if Spot.objects.filter(name=name).exists():
                raise CommandError(f"{name} already has a different ID; no changes were saved.")
            spot = Spot.objects.create(pk=spot_id, name=name, latitude=latitude, longitude=longitude, creator=creator, **values)
            seed_hours(spot)
            created_count += 1
        # Explicit fixture IDs must not leave PostgreSQL's sequence behind.
        with connection.cursor() as cursor:
            for sql in connection.ops.sequence_reset_sql(no_style(), [Spot]):
                cursor.execute(sql)
        self.stdout.write(self.style.SUCCESS(
            f"Created {created_count} and filled in details for {filled_count} demo spots; "
            f"all {len(DEMO_SPOTS)} are available."
        ))
