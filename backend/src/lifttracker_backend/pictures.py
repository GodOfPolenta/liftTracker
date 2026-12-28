# SPDX-License-Identifier: AGPL-3.0-or-later
"""Pictures sent to the assistant, reduced to the picture alone (docs/assistant.md, "Pictures")."""

import base64
import binascii
from typing import Any

MAX_PICTURES = 4
MAX_BYTES = 1_500_000
MAX_SIDE = 2576

#: Tables, frames and scans: what a decoder needs. Place, comments and previews are in the segments left out.
_TABLES = frozenset({0xC4, 0xDB, 0xDD})
_FRAMES = frozenset({0xC0, 0xC1, 0xC2})
_SCAN, _END = 0xDA, 0xD9
_LEFT_OUT = frozenset({*range(0xE0, 0xF0), 0xFE})


def bare_jpeg(raw: bytes) -> bytes:
    """The JPEG without anything that is not picture. ValueError when it is not one, or is too large."""
    if len(raw) > MAX_BYTES or raw[:2] != b"\xff\xd8":
        raise ValueError("not a JPEG, or too large")
    kept = bytearray(raw[:2])
    at, framed, scanned = 2, False, False
    while True:
        while raw[at : at + 2] == b"\xff\xff":  # filling
            at += 1
        if len(raw) < at + 2 or raw[at] != 0xFF:
            raise ValueError("cut or broken")
        marker = raw[at + 1]
        if marker == _END:
            if not scanned:
                raise ValueError("empty")
            return bytes(kept + raw[at : at + 2])
        end = at + 2 + int.from_bytes(raw[at + 2 : at + 4])
        if end < at + 4 or end > len(raw):
            raise ValueError("cut or broken")
        if marker in _FRAMES:
            height, width = int.from_bytes(raw[at + 5 : at + 7]), int.from_bytes(raw[at + 7 : at + 9])
            if framed or end < at + 9 or not (0 < height <= MAX_SIDE and 0 < width <= MAX_SIDE):
                raise ValueError("too large")
            framed = True
        elif marker == _SCAN:
            if not framed:
                raise ValueError("broken")
            scanned = True
            # The scan goes on to the next marker that is not part of it.
            while True:
                end = raw.find(b"\xff", end)
                if end < 0 or end + 1 >= len(raw):
                    raise ValueError("cut")
                if raw[end + 1] == 0 or 0xD0 <= raw[end + 1] <= 0xD7:
                    end += 2
                else:
                    break
        elif marker not in _TABLES and marker not in _LEFT_OUT:
            raise ValueError("a kind of JPEG that is not taken")
        if marker not in _LEFT_OUT:
            kept += raw[at:end]
        at = end


def received(value: Any) -> list[bytes]:
    """The pictures of a message as they arrive, in base64. ValueError when one cannot be taken."""
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > MAX_PICTURES:
        raise ValueError(f"at most {MAX_PICTURES} pictures")
    found = []
    for text in value:
        if not isinstance(text, str) or len(text) > MAX_BYTES * 4 // 3 + 4:
            raise ValueError("a picture is too large")
        try:
            found.append(bare_jpeg(base64.b64decode(text, validate=True)))
        except (binascii.Error, ValueError) as e:
            raise ValueError(f"not a picture this takes: {e}") from e
    return found
