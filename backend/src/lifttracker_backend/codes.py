# SPDX-License-Identifier: AGPL-3.0-or-later
"""Short codes that a person types or scans, and the limit to guessing them."""

import secrets
import time
from collections import deque
from collections.abc import Callable
from typing import Any

#: Crockford's base 32: no letter that looks like a digit, and no U.
ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
CODE_LENGTH = 8
MAX_FAILURES = 10
FAILURE_WINDOW_S = 60.0


def new_code() -> str:
    text = "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))
    return f"{text[:4]}-{text[4:]}"


def clean_code(value: Any) -> str:
    """The code as it is stored: capital letters, no separators, look-alikes read as digits."""
    text = value if isinstance(value, str) else ""
    text = "".join(text.upper().split()).replace("-", "")
    if not text.isascii():
        return ""
    return text.translate(str.maketrans("OIL", "011"))


class Attempts:
    """Wrong codes of the last minute, for the whole server where there is no way to tell who is asking."""

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._failed: deque[float] = deque()

    def blocked(self) -> bool:
        while self._failed and self._failed[0] <= self._clock() - FAILURE_WINDOW_S:
            self._failed.popleft()
        return len(self._failed) >= MAX_FAILURES

    def failed(self) -> None:
        self._failed.append(self._clock())
