"""Create backend targets for the five spots currently shown by mobile fixtures."""

from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.core.management.color import no_style
from django.db import connection, transaction

from spots.models import Spot


# IDs and coordinates match mobile/src/api/spots.js. Hours are deliberately
# unknown here: the mobile fixtures' schedules are made up for UI testing.
DEMO_SPOTS = [
    (1, "Rivera Library", "33.974100", "-117.328200"),
    (2, "Orbach Science Library", "33.974500", "-117.325600"),
    (3, "Student Success Center", "33.975700", "-117.327000"),
    (4, "Bell Tower Lawn", "33.973800", "-117.328100"),
    (5, "Undergraduate Teaching and Learning Facility (UTLF)", "33.975800", "-117.329400"),
]


class Command(BaseCommand):
    help = "Create the five mobile demo spot targets without overwriting existing records (DEBUG only)."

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
        created_count = 0
        for spot_id, name, latitude, longitude in DEMO_SPOTS:
            spot = Spot.objects.filter(pk=spot_id).first()
            if spot:
                if (spot.name, spot.latitude, spot.longitude) != (name, Decimal(latitude), Decimal(longitude)):
                    raise CommandError(f"Spot ID {spot_id} belongs to a different location; no changes were saved.")
                continue
            if Spot.objects.filter(name=name).exists():
                raise CommandError(f"{name} already has a different ID; no changes were saved.")
            Spot.objects.create(pk=spot_id, name=name, latitude=latitude, longitude=longitude, creator=creator)
            created_count += 1
        # Explicit fixture IDs must not leave PostgreSQL's sequence behind.
        with connection.cursor() as cursor:
            for sql in connection.ops.sequence_reset_sql(no_style(), [Spot]):
                cursor.execute(sql)
        self.stdout.write(self.style.SUCCESS(f"Created {created_count} demo spots; all five mobile IDs are available."))
