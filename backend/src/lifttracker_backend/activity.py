# SPDX-License-Identifier: AGPL-3.0-or-later
"""Cardio minutes per week and other activities as training days (docs/stats.md, "Activity"). Pure functions."""

from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from .health_summary import SNOW, Record, other_activities
from .stats import Exercises, Workout, _duration, _instant, _period_start, cardio_part, separate_sessions

GOAL_MIN = 150
MIN_BOUT_S = 600
BRISK_MPS = 1.25  # 4.5 km/h
MIN_DAY_S = 1200
# What the phone calls exercise and is training by itself, but not cardio at a steady effort.
NOT_CARDIO = SNOW | {"strength_training", "weightlifting", "stretching", "yoga", "pilates", "other"}


def activity(
    workouts: list[Workout],
    cardio: list[Workout],
    records: list[Record],
    exercises: Exercises,
    time_zone: str,
    now: datetime | None = None,
) -> dict[str, Any]:
    try:
        zone = ZoneInfo(time_zone)
    except (KeyError, ValueError):
        zone = ZoneInfo("UTC")
    today = (now or datetime.now(UTC)).astimezone(zone).date()
    weeks: dict[str, dict[str, Any]] = {}

    def add(at: datetime, zone_name: str | None, source: str, seconds: float) -> None:
        if seconds >= MIN_BOUT_S:
            start = _period_start(at, zone_name, "week", zone)
            weeks.setdefault(start, {"recorded": 0.0, "phone": 0.0})[source] += seconds

    for session in separate_sessions(workouts, cardio, exercises):
        if at := _instant(session.get("started_at")):
            seconds = (session.get("summary") or {}).get("duration_s") or _duration(session) or 0
            add(at, session.get("time_zone"), "recorded", seconds)
    for w in workouts:
        at, part = _instant(w.get("started_at")), cardio_part(w, exercises)
        if at and part:
            add(at, w.get("time_zone"), "recorded", part["duration_s"])
    days = []
    for record, (begun, ended) in other_activities([*workouts, *cardio], records):
        kind, distance = record["data"]["exercise_type"], record["data"].get("distance_m")
        seconds = (ended - begun).total_seconds()
        walk = kind == "walking"
        if kind not in NOT_CARDIO and (not walk or (distance or 0) / seconds >= BRISK_MPS):
            add(begun, None, "phone", seconds)
        if not walk and seconds >= MIN_DAY_S:
            days.append(
                {
                    "date": _period_start(begun, None, "day", zone),
                    "type": kind,
                    "duration_min": round(seconds / 60),
                    "distance_m": distance,
                }
            )
    this_week = today - timedelta(days=today.weekday())
    first = min((date.fromisoformat(k) for k in weeks), default=this_week)
    rows = []
    for back in range((this_week - first).days // 7, -1, -1):
        start = (this_week - timedelta(weeks=back)).isoformat()
        found = weeks.get(start, {"recorded": 0.0, "phone": 0.0})
        recorded, phone = round(found["recorded"] / 60), round(found["phone"] / 60)
        rows.append(
            {
                "start": start,
                "minutes": recorded + phone,
                "recorded_min": recorded,
                "phone_min": phone,
                "partial": back == 0,
            }
        )
    return {"goal_min": GOAL_MIN, "weeks": rows, "days": sorted(days, key=lambda d: d["date"])}
