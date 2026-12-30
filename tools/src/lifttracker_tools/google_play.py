# SPDX-License-Identifier: AGPL-3.0-or-later
"""Puts the bundles of a release on Google Play's internal test (docs/releasing.md, docs/adr/0042).

`GOOGLE_PLAY_TOKEN=... python3 google_play.py --name 1.2.3 --phone phone.aab --watch watch.aab`
Only the standard library, so that the workflow has nothing to install.
"""

import argparse
import contextlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from pathlib import Path

HOST = "https://androidpublisher.googleapis.com"
PACKAGE = "io.github.lifttracker.app"
# Google's documentation says "qa", its answers have also said "internal".
INTERNAL = ("internal", "qa")
MAX_NOTES = 500

Call = Callable[..., dict]


class PlayError(Exception):
    """Google refused a request; the text is its own."""


def google(token: str) -> Call:
    def call(method: str, path: str, body: dict | bytes | None = None, **query: str) -> dict:
        url = f"{HOST}{path}" + (f"?{urllib.parse.urlencode(query)}" if query else "")
        raw = isinstance(body, bytes)
        data = body if raw or body is None else json.dumps(body).encode()
        request = urllib.request.Request(url, data=data, method=method)  # noqa: S310
        request.add_header("Authorization", f"Bearer {token}")
        request.add_header("Content-Type", "application/octet-stream" if raw else "application/json")
        try:
            with urllib.request.urlopen(request, timeout=300) as answer:  # noqa: S310
                return json.loads(answer.read() or b"{}")
        except urllib.error.HTTPError as error:
            text = error.read().decode(errors="replace")
            with contextlib.suppress(ValueError, KeyError, TypeError):
                text = json.loads(text)["error"]["message"]
            raise PlayError(f"{error.code}: {text}") from error

    return call


def internal_track(tracks: list[str], prefix: str = "") -> str:
    for name in INTERNAL:
        if prefix + name in tracks:
            return prefix + name
    raise PlayError(f"No internal test {prefix or 'for phones'} among the tracks {tracks}")


def send(
    call: Call, bundles: dict[str, bytes], name: str, notes: str, status: str, send_changes: bool
) -> dict[str, int]:
    """One edit with every bundle: Google takes all of it or nothing."""
    app = f"/androidpublisher/v3/applications/{PACKAGE}/edits"
    edit = f"{app}/{call('POST', app, {})['id']}"
    tracks = [track["track"] for track in call("GET", f"{edit}/tracks").get("tracks", [])]
    codes = {}
    for prefix, bundle in bundles.items():
        track = internal_track(tracks, prefix)
        code = call("POST", f"/upload{edit}/bundles", bundle, uploadType="media")["versionCode"]
        release = {"name": name, "versionCodes": [str(code)], "status": status}
        if notes:
            release["releaseNotes"] = [{"language": "en-US", "text": notes}]
        call("PUT", f"{edit}/tracks/{track}", {"track": track, "releases": [release]})
        codes[track] = code
    # Without the first one, Google would take back a review in progress and send everything again.
    query = {"changesInReviewBehavior": "ERROR_IF_IN_REVIEW"}
    if not send_changes:
        query["changesNotSentForReview"] = "true"
    call("POST", f"{edit}:commit", **query)
    return codes


def publish(
    call: Call, bundles: dict[str, bytes], name: str, notes: str = "", send_changes: bool = False
) -> tuple[str, dict[str, int]]:
    """Gives the release to the testers. Until Google has reviewed the app it may accept only a draft."""
    try:
        return "completed", send(call, bundles, name, notes, "completed", send_changes)
    except PlayError as error:
        if "draft app" not in str(error):
            raise
    return "draft", send(call, bundles, name, notes, "draft", send_changes)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--name", required=True)
    parser.add_argument("--phone", type=Path, required=True)
    parser.add_argument("--watch", type=Path, required=True)
    parser.add_argument("--notes", default="")
    parser.add_argument(
        "--send-changes", action="store_true", help="changes saved in the Play Console may go to review"
    )
    args = parser.parse_args()
    if len(args.notes) > MAX_NOTES:
        print(f"::error::The notes have {len(args.notes)} characters, Google takes {MAX_NOTES}")
        return 1
    bundles = {"": args.phone.read_bytes(), "wear:": args.watch.read_bytes()}
    call = google(os.environ["GOOGLE_PLAY_TOKEN"])
    try:
        status, codes = publish(call, bundles, args.name, args.notes.strip(), args.send_changes)
    except PlayError as error:
        print(f"::error::Google Play refused the release. {error}")
        return 1
    sent = ", ".join(f"{track} {code}" for track, code in codes.items())
    if status == "draft":
        print(f"::warning::Uploaded as a draft ({sent}): start both releases by hand in the Play Console")
    else:
        print(f"::notice::Out to the testers: {sent}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
