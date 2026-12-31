# SPDX-License-Identifier: AGPL-3.0-or-later
"""Admin command line: users and tokens. Run inside the container, e.g.
`docker compose exec backend lifttracker-admin create-user alice`."""

import argparse
import sys

from .animations import update as update_animations
from .config import load_settings
from .db import Database


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="lifttracker-admin", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("create-user", help="create a user and print a first token")
    p.add_argument("name")
    p.add_argument("--label", default="phone", help="what the token is for (default: phone)")
    p = sub.add_parser("create-token", help="create another token for a user")
    p.add_argument("name")
    p.add_argument("--label", required=True)
    p.add_argument("--read-only", action="store_true", help="the token can read but not write")
    p.add_argument("--ai", action="store_true", help="the token is for an AI assistant: what it writes is marked so")
    p = sub.add_parser("revoke", help="revoke a user's tokens (all, or only those with a label)")
    p.add_argument("name")
    p.add_argument("--label")
    sub.add_parser("list-users", help="list users and their active token count")
    p = sub.add_parser("list-tokens", help="list a user's active tokens: label, rights, when last used")
    p.add_argument("name")
    sub.add_parser("update-animations", help="download the exercise animations that are missing or changed")
    args = parser.parse_args(argv)

    if args.command == "update-animations":
        try:
            downloaded, deleted = update_animations(load_settings())
        except OSError as e:
            print(f"animations not complete: {e}", file=sys.stderr)
            return 1
        print(f"animations: {downloaded} downloaded, {deleted} old ones deleted")
        return 0
    db = Database(load_settings().db_path)
    if args.command == "list-users":
        for row in db.list_users():
            print(f"{row['name']}\tactive tokens: {row['tokens']}\tcreated {row['created_at']}")
        return 0
    if args.command == "create-user":
        if db.find_user(args.name) is not None:
            print(f"user {args.name!r} already exists", file=sys.stderr)
            return 1
        user_id = db.create_user(args.name)
        print(f"user {args.name!r} created ({user_id})")
        print(f"token ({args.label}), shown only once:\n{db.create_token(user_id, args.label)}")
        return 0
    user_id = db.find_user(args.name)
    if user_id is None:
        print(f"no user {args.name!r}", file=sys.stderr)
        return 1
    if args.command == "list-tokens":
        for t in db.list_tokens(user_id):
            used = t["last_used_at"] or "never (or before 0.14)"
            print(f"{t['label']}\t{t['scope']}\t{t['actor']}\tcreated {t['created_at']}\tlast used {used}")
        return 0
    if args.command == "create-token":
        scope = "read" if args.read_only else "read_write"
        token = db.create_token(user_id, args.label, scope, "ai" if args.ai else "user")
        print(f"token ({args.label}, {scope}), shown only once:\n{token}")
    else:
        print(f"revoked {db.revoke_tokens(user_id, args.label)} token(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
