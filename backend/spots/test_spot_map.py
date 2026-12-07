from datetime import time, timedelta
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from .management.commands.seed_demo_spots import DEMO_SPOTS
from .models import BusynessReport, OpeningHours, Spot

LIST_URL = "/api/v1/spots/"


def detail_url(spot_id):
    return f"/api/v1/spots/{spot_id}/"


class SpotMapTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="scotty", email="scotty@ucr.edu")
        cls.rivera = Spot.objects.create(
            creator=cls.user, name="Rivera Library", latitude="33.974100", longitude="-117.328200",
            description="Main campus library.", noise_level="quiet", has_outlets=True, has_wifi=True,
            is_indoor=True, is_group_friendly=True, hours_status=Spot.HoursStatus.SCHEDULED,
        )
        cls.lawn = Spot.objects.create(
            creator=cls.user, name="Bell Tower Lawn", latitude="33.973800", longitude="-117.328100",
            noise_level="moderate", has_outlets=False, is_indoor=False,
        )
        OpeningHours.objects.create(spot=cls.rivera, weekday=1, opens_at=time(8), closes_at=time(20))
        OpeningHours.objects.create(spot=cls.rivera, weekday=0, opens_at=time(8), closes_at=time(2), closes_next_day=True)

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.user)


class SpotListTests(SpotMapTestCase):
    def test_lists_spots_by_name_with_map_fields(self):
        response = self.client.get(LIST_URL)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        self.assertEqual([spot["name"] for spot in response.data["results"]], ["Bell Tower Lawn", "Rivera Library"])
        self.assertEqual(response.data["results"][1], {
            "id": self.rivera.pk, "name": "Rivera Library", "description": "Main campus library.",
            "latitude": "33.974100", "longitude": "-117.328200", "noise_level": "quiet",
            "has_outlets": True, "has_wifi": True, "is_indoor": True, "is_group_friendly": True,
            "hours_status": "scheduled", "busyness_level": None, "busyness_reported_at": None,
        })

    def test_pins_carry_the_latest_current_busyness(self):
        now = timezone.now()
        report = lambda spot, level, minutes_ago: BusynessReport.objects.create(
            spot=spot, reporter=self.user, level=level,
            reported_at=now - timedelta(minutes=minutes_ago),
            expires_at=now - timedelta(minutes=minutes_ago) + timedelta(hours=1),
        )
        report(self.rivera, "empty", 30)
        latest = report(self.rivera, "packed", 5)
        report(self.lawn, "some_seats", 90)  # expired

        pins = {spot["name"]: spot for spot in self.client.get(LIST_URL).data["results"]}

        self.assertEqual(pins["Rivera Library"]["busyness_level"], "packed")
        self.assertEqual(pins["Rivera Library"]["busyness_reported_at"], latest.reported_at.isoformat().replace("+00:00", "Z"))
        self.assertIsNone(pins["Bell Tower Lawn"]["busyness_level"])

    def test_filters_by_features(self):
        names = lambda query: [spot["name"] for spot in self.client.get(LIST_URL + query).data["results"]]

        self.assertEqual(names("?noise_level=quiet"), ["Rivera Library"])
        self.assertEqual(names("?has_outlets=true"), ["Rivera Library"])
        self.assertEqual(names("?is_indoor=false"), ["Bell Tower Lawn"])
        # Unknown features (null) match neither true nor false.
        self.assertEqual(names("?has_wifi=false"), [])
        self.assertEqual(names("?noise_level=quiet&is_group_friendly=true"), ["Rivera Library"])

    def test_rejects_invalid_filter_values(self):
        response = self.client.get(LIST_URL + "?noise_level=silent&has_wifi=yes")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data, {
            "noise_level": ["Use quiet, moderate, or loud."],
            "has_wifi": ["Use true or false."],
        })

    def test_requires_an_active_account(self):
        self.assertEqual(APIClient().get(LIST_URL).status_code, 401)
        disabled = get_user_model().objects.create_user(username="off", email="off@ucr.edu", is_active=False)
        client = APIClient()
        client.force_authenticate(disabled)
        self.assertEqual(client.get(LIST_URL).status_code, 403)

    def test_is_read_only(self):
        response = self.client.post(LIST_URL, {"name": "New spot"}, format="json")
        self.assertEqual(response.status_code, 405)


class SpotDetailTests(SpotMapTestCase):
    def test_returns_the_spot_with_ordered_hours(self):
        response = self.client.get(detail_url(self.rivera.pk))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["name"], "Rivera Library")
        self.assertEqual(response.data["timezone"], "America/Los_Angeles")
        self.assertEqual(response.data["location_details"], "")
        self.assertEqual(response.data["opening_hours"], [
            {"weekday": 0, "opens_at": "08:00:00", "closes_at": "02:00:00", "closes_next_day": True},
            {"weekday": 1, "opens_at": "08:00:00", "closes_at": "20:00:00", "closes_next_day": False},
        ])

    def test_unscheduled_spots_have_no_hours(self):
        response = self.client.get(detail_url(self.lawn.pk))

        self.assertEqual(response.data["hours_status"], "unknown")
        self.assertEqual(response.data["opening_hours"], [])

    def test_unknown_spot_is_404(self):
        self.assertEqual(self.client.get(detail_url(9999)).status_code, 404)

    def test_requires_login_and_is_read_only(self):
        self.assertEqual(APIClient().get(detail_url(self.rivera.pk)).status_code, 401)
        self.assertEqual(self.client.delete(detail_url(self.rivera.pk)).status_code, 405)


@override_settings(DEBUG=True)
class SeedDemoSpotsTests(TestCase):
    def setUp(self):
        self.staff = get_user_model().objects.create_user(username="admin", email="admin@ucr.edu", is_staff=True)

    def seed(self):
        call_command("seed_demo_spots", stdout=StringIO())

    def test_creates_every_geotagged_spot_with_features(self):
        self.seed()

        self.assertEqual(Spot.objects.count(), len(DEMO_SPOTS))
        hub = Spot.objects.get(pk=6)
        self.assertEqual(hub.name, "Highlander Union Building (HUB)")
        self.assertEqual((hub.noise_level, hub.has_outlets, hub.is_indoor), ("loud", True, True))

    def test_fills_missing_features_without_overwriting(self):
        Spot.objects.create(pk=1, creator=self.staff, name="Rivera Library",
                            latitude="33.974100", longitude="-117.328200", noise_level="moderate")

        self.seed()
        self.seed()

        rivera = Spot.objects.get(pk=1)
        self.assertEqual(rivera.noise_level, "moderate")
        self.assertEqual(rivera.description, "Main campus library with group study rooms.")
        self.assertTrue(rivera.has_outlets)
        self.assertEqual(Spot.objects.count(), len(DEMO_SPOTS))


@override_settings(DEBUG=True)
class SeedDemoHoursTests(TestCase):
    def setUp(self):
        self.staff = get_user_model().objects.create_user(username="admin", email="admin@ucr.edu", is_staff=True)

    def seed(self):
        call_command("seed_demo_spots", stdout=StringIO())

    def test_every_demo_spot_gets_known_hours(self):
        self.seed()

        statuses = dict(Spot.objects.values_list("pk", "hours_status"))
        self.assertNotIn("unknown", statuses.values())
        self.assertEqual(statuses[4], "always_accessible")  # Bell Tower Lawn
        self.assertEqual(statuses[9], "always_accessible")  # Surge Building Courtyard
        self.assertFalse(OpeningHours.objects.filter(spot_id__in=[4, 9]).exists())
        self.assertEqual(statuses[1], "scheduled")

    def test_library_hours_run_past_midnight_on_weeknights(self):
        self.seed()

        rivera = {(h.weekday, h.opens_at, h.closes_at, h.closes_next_day)
                  for h in OpeningHours.objects.filter(spot_id=1)}
        self.assertEqual(len(rivera), 7)
        self.assertIn((0, time(7, 30), time(0, 0), True), rivera)       # Monday until midnight
        self.assertIn((4, time(7, 30), time(18, 0), False), rivera)     # Friday
        self.assertIn((6, time(13, 0), time(21, 0), False), rivera)     # Sunday
        self.assertEqual(OpeningHours.objects.filter(spot_id=3).count(), 5)  # weekdays only

    def test_reseeding_keeps_hours_someone_entered(self):
        Spot.objects.create(pk=1, creator=self.staff, name="Rivera Library",
                            latitude="33.974100", longitude="-117.328200",
                            hours_status=Spot.HoursStatus.SCHEDULED)
        OpeningHours.objects.create(spot_id=1, weekday=2, opens_at=time(10), closes_at=time(12))

        self.seed()
        self.seed()

        self.assertEqual(list(OpeningHours.objects.filter(spot_id=1).values_list("weekday", "opens_at")),
                         [(2, time(10))])
        self.assertEqual(OpeningHours.objects.filter(spot_id=2).count(), 7)
