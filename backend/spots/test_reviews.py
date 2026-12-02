from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import Review, Spot
from .serializers import REVIEW_COMMENT_MAX_LENGTH


class SpotReviewsApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.author = user_model.objects.create_user(
            username="scotty", email="scotty@ucr.edu", first_name="Scotty", last_name="Highlander",
        )
        cls.other = user_model.objects.create_user(username="maya", email="maya@ucr.edu")
        cls.spot = Spot.objects.create(
            creator=cls.author, name="Rivera Library", latitude="33.974100", longitude="-117.328200",
        )
        cls.other_spot = Spot.objects.create(
            creator=cls.author, name="Orbach Library", latitude="33.974500", longitude="-117.325600",
        )

    def setUp(self):
        self.client.force_authenticate(self.author)

    def url(self, spot_id=None):
        return reverse("spot-reviews", kwargs={"spot_id": spot_id or self.spot.pk})

    def add_review(self, rating, author=None, spot=None, age_days=0, comment=""):
        if author is None:
            # One review per author per spot, so each seeded review gets its own author.
            number = get_user_model().objects.count()
            author = get_user_model().objects.create_user(
                username=f"reviewer{number}", email=f"reviewer{number}@ucr.edu",
            )
        review = Review.objects.create(
            spot=spot or self.spot, author=author, rating=rating, comment=comment,
        )
        if age_days:
            stamp = timezone.now() - timedelta(days=age_days)
            Review.objects.filter(pk=review.pk).update(created_at=stamp, updated_at=stamp)
        return review

    # Listing

    def test_list_is_newest_first_with_author_and_summary(self):
        older = self.add_review(3, age_days=5, comment="Fine.")
        newer = self.add_review(5, author=self.author, age_days=1, comment="Great outlets.")
        self.add_review(1, spot=self.other_spot)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 2)
        self.assertIsNone(response.data["next"])
        self.assertEqual([item["id"] for item in response.data["results"]], [newer.pk, older.pk])
        first = response.json()["results"][0]
        self.assertEqual(
            set(first), {"id", "spot", "author", "rating", "comment", "created_at", "updated_at"},
        )
        self.assertEqual(first["spot"], self.spot.pk)
        self.assertEqual(
            first["author"], {"username": "scotty", "first_name": "Scotty", "last_name": "Highlander"},
        )
        self.assertEqual(response.json()["summary"], {
            "review_count": 2,
            "average_rating": 4.0,
            "rating_counts": {"1": 0, "2": 0, "3": 1, "4": 0, "5": 1},
        })
        self.assertEqual(response.json()["my_review"], first)

    def test_empty_list_has_null_average(self):
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["results"], [])
        self.assertIsNone(response.json()["my_review"])
        self.assertEqual(response.json()["summary"], {
            "review_count": 0,
            "average_rating": None,
            "rating_counts": {"1": 0, "2": 0, "3": 0, "4": 0, "5": 0},
        })

    def test_list_is_paginated_but_summary_covers_every_review(self):
        for index in range(21):
            self.add_review(5 if index % 3 else 2)

        response = self.client.get(self.url())

        self.assertEqual(response.data["count"], 21)
        self.assertEqual(len(response.data["results"]), 20)
        self.assertIsNotNone(response.data["next"])
        self.assertEqual(response.data["summary"]["review_count"], 21)
        self.assertEqual(response.data["summary"]["rating_counts"]["2"], 7)
        self.assertEqual(response.data["summary"]["average_rating"], 4.0)
        second_page = self.client.get(self.url(), {"page": 2})
        self.assertEqual(len(second_page.data["results"]), 1)

    def test_my_review_is_returned_even_when_on_a_later_page(self):
        mine = self.add_review(4, author=self.author, age_days=30)
        for _ in range(20):
            self.add_review(5)

        response = self.client.get(self.url())

        self.assertNotIn(mine.pk, [item["id"] for item in response.data["results"]])
        self.assertEqual(response.data["my_review"]["id"], mine.pk)
        self.client.force_authenticate(self.other)
        self.assertIsNone(self.client.get(self.url()).data["my_review"])

    def test_average_is_rounded_to_two_decimals(self):
        for rating in [5, 4, 4]:
            self.add_review(rating)
        response = self.client.get(self.url())
        self.assertEqual(response.data["summary"]["average_rating"], 4.33)

    # Creating

    def test_create_review_as_caller(self):
        response = self.client.post(
            self.url(), {"rating": 4, "comment": "  Quiet after 6pm.  "}, format="json",
        )

        self.assertEqual(response.status_code, 201)
        review = Review.objects.get()
        self.assertEqual((review.spot, review.author, review.rating), (self.spot, self.author, 4))
        self.assertEqual(review.comment, "Quiet after 6pm.")
        self.assertEqual(response.data["id"], review.pk)
        self.assertEqual(response.data["author"]["username"], "scotty")
        self.assertEqual(response.data["comment"], "Quiet after 6pm.")

    def test_comment_is_optional_and_may_be_blank(self):
        for body in [{"rating": 5}, {"rating": 5, "comment": ""}, {"rating": 5, "comment": "   "}]:
            with self.subTest(body=body):
                Review.objects.all().delete()
                response = self.client.post(self.url(), body, format="json")
                self.assertEqual(response.status_code, 201)
                self.assertEqual(response.data["comment"], "")

    def test_second_post_updates_the_callers_review(self):
        first = self.client.post(self.url(), {"rating": 2, "comment": "Loud."}, format="json")
        original = Review.objects.get()
        stamp = timezone.now() - timedelta(days=3)
        Review.objects.filter(pk=original.pk).update(created_at=stamp, updated_at=stamp)

        second = self.client.post(self.url(), {"rating": 5, "comment": "Better now."}, format="json")

        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 200)
        review = Review.objects.get()
        self.assertEqual(review.pk, original.pk)
        self.assertEqual((review.rating, review.comment), (5, "Better now."))
        self.assertEqual(review.created_at, stamp)
        self.assertGreater(review.updated_at, stamp)
        self.assertEqual(second.data["id"], original.pk)
        self.assertEqual(second.data["rating"], 5)
        summary = self.client.get(self.url()).data["summary"]
        self.assertEqual((summary["review_count"], summary["average_rating"]), (1, 5.0))

    def test_update_without_comment_clears_it(self):
        self.client.post(self.url(), {"rating": 3, "comment": "Okay."}, format="json")
        response = self.client.post(self.url(), {"rating": 4}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Review.objects.get().comment, "")

    def test_invalid_update_leaves_existing_review_unchanged(self):
        self.client.post(self.url(), {"rating": 3, "comment": "Okay."}, format="json")
        response = self.client.post(self.url(), {"rating": 9, "comment": "Nope"}, format="json")
        self.assertEqual(response.status_code, 400)
        review = Review.objects.get()
        self.assertEqual((review.rating, review.comment), (3, "Okay."))

    def test_updating_does_not_touch_other_users_or_spots(self):
        theirs = self.add_review(1, author=self.other, comment="Theirs.")
        elsewhere = self.add_review(2, author=self.author, spot=self.other_spot)
        self.client.post(self.url(), {"rating": 5}, format="json")
        self.client.post(self.url(), {"rating": 4}, format="json")

        theirs.refresh_from_db()
        elsewhere.refresh_from_db()
        self.assertEqual((theirs.rating, theirs.comment), (1, "Theirs."))
        self.assertEqual(elsewhere.rating, 2)
        self.assertEqual(Review.objects.count(), 3)

    def test_invalid_ratings_are_rejected(self):
        for rating in [0, 6, -1, 4.5, 4.0, "5", True, None, [], {}]:
            with self.subTest(rating=rating):
                response = self.client.post(self.url(), {"rating": rating}, format="json")
                self.assertEqual(response.status_code, 400)
                self.assertIn("rating", response.data)
        response = self.client.post(self.url(), {"comment": "No stars"}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("rating", response.data)
        self.assertFalse(Review.objects.exists())

    def test_invalid_comments_are_rejected(self):
        for comment in [None, 5, True, ["text"], "x" * (REVIEW_COMMENT_MAX_LENGTH + 1)]:
            with self.subTest(comment=comment if not isinstance(comment, str) else len(comment)):
                response = self.client.post(
                    self.url(), {"rating": 3, "comment": comment}, format="json",
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn("comment", response.data)
        self.assertFalse(Review.objects.exists())

    def test_unknown_and_read_only_fields_are_rejected(self):
        for field, value in [
            ("author", self.other.pk), ("spot", self.other_spot.pk), ("id", 99),
            ("created_at", "2026-01-01T00:00:00Z"), ("stars", 5),
        ]:
            with self.subTest(field=field):
                response = self.client.post(
                    self.url(), {"rating": 3, field: value}, format="json",
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn(field, response.data)
        self.assertFalse(Review.objects.exists())

    def test_non_object_and_non_json_bodies_are_rejected(self):
        self.assertEqual(self.client.post(self.url(), [1], format="json").status_code, 400)
        self.assertEqual(
            self.client.post(self.url(), "{bad", content_type="application/json").status_code, 400,
        )
        self.assertEqual(self.client.post(self.url(), {"rating": 3}).status_code, 415)
        self.assertFalse(Review.objects.exists())

    # Access

    def test_unknown_spot_is_404_for_list_and_create(self):
        missing = self.other_spot.pk + 100
        self.assertEqual(self.client.get(self.url(missing)).status_code, 404)
        self.assertEqual(
            self.client.post(self.url(missing), {"rating": "bad"}, format="json").status_code, 404,
        )

    def test_login_is_required(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url()).status_code, 401)
        self.assertEqual(self.client.post(self.url(), {"rating": 5}, format="json").status_code, 401)
        self.assertFalse(Review.objects.exists())

    def test_disabled_accounts_cannot_read_or_post(self):
        get_user_model().objects.filter(pk=self.author.pk).update(is_active=False)
        self.assertEqual(self.client.get(self.url()).status_code, 403)
        self.assertEqual(self.client.post(self.url(), {"rating": 5}, format="json").status_code, 403)
        self.assertFalse(Review.objects.exists())

    def test_unsupported_methods(self):
        for method in [self.client.put, self.client.patch, self.client.delete]:
            with self.subTest(method=method.__name__):
                self.assertEqual(method(self.url(), {}, format="json").status_code, 405)
