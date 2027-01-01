# SPDX-License-Identifier: AGPL-3.0-or-later
import pytest

from lifttracker_tools.google_play import PlayError, publish

BUNDLES = {"": b"phone", "wear:": b"watch"}
DRAFT_ONLY = "400: Only releases with status draft may be created on draft app."


class Play:
    """Answers like Google; `refuse` is the text for a commit with an active release."""

    def __init__(self, refuse=None, tracks=("production", "internal", "wear:internal"), started=()):
        self.refuse, self.tracks, self.started = refuse, tracks, started
        self.edits, self.releases, self.commits = 0, {}, []

    def __call__(self, method, path, body=None, **query):
        if path.endswith("/edits"):
            self.edits += 1
            self.releases = {}
            return {"id": str(self.edits)}
        if path.endswith("/tracks"):
            active = [{"track": t, "releases": [{"status": "completed"}]} for t in self.started]
            return {"tracks": [{"track": t} for t in self.tracks] + active}
        if path.endswith("/bundles"):
            assert path.startswith("/upload/androidpublisher/")
            return {"versionCode": {b"phone": 903, b"watch": 100000903}[body]}
        if method == "PUT":
            self.releases[body["track"]] = body["releases"][0]
            return body
        assert path.endswith(":commit")
        if self.refuse and any(r["status"] == "completed" for r in self.releases.values()):
            raise PlayError(self.refuse)
        self.commits.append(query)
        return {}


def test_phone_and_watch_go_out_together():
    play = Play()
    assert publish(play, BUNDLES, "0.9.3", "New") == ("completed", {"internal": 903, "wear:internal": 100000903})
    assert play.releases["wear:internal"] == {
        "name": "0.9.3",
        "versionCodes": ["100000903"],
        "status": "completed",
        "releaseNotes": [{"language": "en-US", "text": "New"}],
    }
    assert len(play.commits) == 1


def test_the_documented_track_names_work_too():
    _, codes = publish(Play(tracks=("qa", "wear:qa")), BUNDLES, "0.9.3")
    assert list(codes) == ["qa", "wear:qa"]


def test_an_app_not_reviewed_yet_gets_a_draft():
    play = Play(refuse=DRAFT_ONLY)
    assert publish(play, BUNDLES, "0.9.3")[0] == "draft"
    assert play.edits == 2
    assert {r["status"] for r in play.releases.values()} == {"draft"}


def test_any_other_refusal_stops():
    play = Play(refuse="403: Version code 903 has already been used.")
    with pytest.raises(PlayError, match="already been used"):
        publish(play, BUNDLES, "0.9.3")
    assert play.edits == 1


def test_without_a_track_for_the_watch_nothing_goes_out():
    play = Play(tracks=("internal",))
    with pytest.raises(PlayError, match="wear:"):
        publish(play, BUNDLES, "0.9.3")
    assert play.commits == []


def test_closed_tests_already_started_get_the_same_release():
    play = Play(tracks=("internal", "wear:internal", "Old"), started=("production", "beta", "alpha", "wear:Watch"))
    _, codes = publish(play, BUNDLES, "0.9.3")
    assert codes == {"internal": 903, "alpha": 903, "wear:internal": 100000903, "wear:Watch": 100000903}
    assert set(play.releases) == set(codes)


def test_a_new_version_takes_the_place_of_one_in_review():
    play = Play()
    publish(play, BUNDLES, "0.9.3")
    assert play.commits == [{"changesInReviewBehavior": "CANCEL_IN_REVIEW_AND_SUBMIT"}]
