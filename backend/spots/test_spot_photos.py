import shutil
import tempfile
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .models import Spot, SpotPhoto
from .services import PHOTO_MAX_BYTES

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
AT_SPOT = {"latitude": "33.974150", "longitude": "-117.328200", "accuracy": "10"}


def photo_file(content=JPEG, name="photo.jpg"):
    return SimpleUploadedFile(name, content, content_type="image/jpeg")


class SpotPhotoTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        users = get_user_model().objects
        cls.user = users.create_user(username="scotty", email="scotty@ucr.edu")
        cls.other = users.create_user(username="other", email="other@ucr.edu")
        cls.staff = users.create_user(username="admin", email="admin@ucr.edu", is_staff=True)
        cls.spot = Spot.objects.create(creator=cls.user, name="Rivera Library", latitude="33.974100", longitude="-117.328200")

    def setUp(self):
        self.media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)
        settings_override = override_settings(MEDIA_ROOT=self.media)
        settings_override.enable()
        self.addCleanup(settings_override.disable)
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.url = f"/api/v1/spots/{self.spot.pk}/photos/"

    def upload(self, client=None, **fields):
        data = {"photo": photo_file(), "caption": "Window seats", **AT_SPOT, **fields}
        return (client or self.client).post(self.url, data, format="multipart")

    def stored_files(self):
        return [path for path in Path(self.media).rglob("*") if path.is_file()]

    def test_upload_stores_a_geotagged_photo(self):
        response = self.upload(caption="  Window seats  ")

        self.assertEqual(response.status_code, 201, response.data)
        photo = SpotPhoto.objects.get()
        self.assertEqual((photo.caption, str(photo.latitude), str(photo.longitude)), ("Window seats", "33.974150", "-117.328200"))
        self.assertTrue(photo.storage_key.startswith(f"spot_photos/{self.spot.pk}/"))
        self.assertTrue(photo.storage_key.endswith(".jpg"))
        self.assertEqual(len(self.stored_files()), 1)
        self.assertEqual(response.data["uploader"], {"username": "scotty"})
        self.assertEqual(response.data["distance_meters"], 6)
        self.assertTrue(response.data["is_mine"])
        self.assertTrue(response.data["url"].startswith("http://testserver/media/spot_photos/"))

    def test_png_keeps_its_extension(self):
        self.upload(photo=photo_file(PNG, "shot.png"))
        self.assertTrue(SpotPhoto.objects.get().storage_key.endswith(".png"))

    def test_rejects_photos_taken_away_from_the_spot(self):
        response = self.upload(latitude="33.981400", longitude="-117.327500")

        self.assertEqual(response.status_code, 400)
        self.assertIn("Move within 100 m to add a photo.", response.data["location"][0])
        self.assertFalse(SpotPhoto.objects.exists())
        self.assertEqual(self.stored_files(), [])

    def test_rejects_files_that_are_not_photos(self):
        response = self.upload(photo=photo_file(b"%PDF-1.7 not a photo", "notes.jpg"))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data, {"photo": ["Upload a JPEG or PNG photo."]})

    def test_rejects_large_photos(self):
        response = self.upload(photo=photo_file(JPEG + b"\x00" * PHOTO_MAX_BYTES))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data, {"photo": ["Photos must be 5 MB or smaller."]})

    def test_requires_photo_and_location(self):
        response = self.client.post(self.url, {"caption": "No photo"}, format="multipart")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(set(response.data), {"photo", "latitude", "longitude"})

    def test_rejects_unknown_fields_and_json(self):
        self.assertEqual(self.upload(uploader="someone").data, {"uploader": ["Unknown field."]})
        response = self.client.post(self.url, {"caption": "x", **AT_SPOT}, format="json")
        self.assertEqual(response.status_code, 415)

    def test_lists_newest_first_for_everyone(self):
        self.upload(caption="First")
        self.upload(client=self.as_client(self.other), caption="Second")

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual([photo["caption"] for photo in response.data["results"]], ["Second", "First"])
        self.assertEqual([photo["is_mine"] for photo in response.data["results"]], [False, True])

    def test_requires_login_and_known_spot(self):
        self.assertEqual(APIClient().get(self.url).status_code, 401)
        self.assertEqual(self.client.get("/api/v1/spots/999/photos/").status_code, 404)

    def test_uploader_or_staff_can_delete(self):
        photo_id = self.upload().data["id"]
        delete_url = f"{self.url}{photo_id}/"

        self.assertEqual(self.as_client(self.other).delete(delete_url).status_code, 403)
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.client.delete(delete_url).status_code, 204)
        self.assertFalse(SpotPhoto.objects.exists())
        self.assertEqual(self.stored_files(), [])

        staff_photo = self.upload().data["id"]
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.as_client(self.staff).delete(f"{self.url}{staff_photo}/").status_code, 204)
        self.assertEqual(self.client.delete(f"{self.url}{staff_photo}/").status_code, 404)

    def as_client(self, user):
        client = APIClient()
        client.force_authenticate(user)
        return client
