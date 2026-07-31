from parrot_caption.models import ViewerPreference


def test_viewers_have_independent_language_preferences(db):
    db.add_all(
        [
            ViewerPreference(viewer_id="one", target_language="en"),
            ViewerPreference(viewer_id="two", target_language="ja"),
        ]
    )
    db.commit()
    assert db.get(ViewerPreference, "one").target_language == "en"
    assert db.get(ViewerPreference, "two").target_language == "ja"
