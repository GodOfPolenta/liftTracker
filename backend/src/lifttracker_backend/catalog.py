# SPDX-License-Identifier: AGPL-3.0-or-later
"""Built-in exercise catalog (public-domain data shipped with the package)."""

import hashlib
import json
from functools import lru_cache
from importlib import resources
from typing import Any


@lru_cache(maxsize=1)
def builtin() -> tuple[dict[str, dict[str, Any]], str]:
    """Exercises by id and a version string derived from the content."""
    raw = resources.files("lifttracker_backend").joinpath("catalog.json").read_bytes()
    exercises = json.loads(raw)["exercises"]
    return {e["id"]: e for e in exercises}, hashlib.sha256(raw).hexdigest()[:16]


def is_builtin(exercise_id: str) -> bool:
    return exercise_id in builtin()[0]
