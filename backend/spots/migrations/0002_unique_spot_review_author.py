from django.conf import settings
from django.db import migrations, models


def keep_latest_review_per_author(apps, schema_editor):
    """Delete older duplicates so the unique constraint can be added.

    Before this migration a user could review the same spot more than once.
    The most recently updated review (highest id on ties) is the one kept.
    """
    Review = apps.get_model("spots", "Review")
    seen = set()
    stale_ids = []
    for review_id, spot_id, author_id in (
        Review.objects.order_by("spot_id", "author_id", "-updated_at", "-id")
        .values_list("id", "spot_id", "author_id")
    ):
        if (spot_id, author_id) in seen:
            stale_ids.append(review_id)
        else:
            seen.add((spot_id, author_id))
    Review.objects.filter(id__in=stale_ids).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("spots", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.RunPython(keep_latest_review_per_author, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="review",
            constraint=models.UniqueConstraint(
                fields=("spot", "author"), name="unique_spot_review_author",
            ),
        ),
    ]
