# SPDX-License-Identifier: AGPL-3.0-or-later
"""Text that an AI wrote or will read."""

import unicodedata


def clean(text: str) -> str:
    """Without the characters nobody sees, where orders for an AI can hide."""
    return "".join(
        ch
        for ch in text
        if ch in "\n\t"
        or (unicodedata.category(ch) not in ("Cc", "Cf", "Co", "Cs") and not 0xE0100 <= ord(ch) <= 0xE01EF)
    )
