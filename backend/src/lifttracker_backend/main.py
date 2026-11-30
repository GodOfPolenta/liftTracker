# SPDX-License-Identifier: AGPL-3.0-or-later
"""ASGI entry point: `uvicorn lifttracker_backend.main:app`."""

from .app import create_app

app = create_app()
