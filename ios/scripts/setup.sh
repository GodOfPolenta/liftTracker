#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# On a Mac, before opening the project: writes Local.xcconfig with your team and an identifier of your own, then
# makes and opens the project. Usage: scripts/setup.sh [TEAM_ID]
set -euo pipefail
cd "$(dirname "$0")/.."
team=${1:-}
if [[ -z "$team" ]]; then
  # The teams of the accounts added in Xcode > Settings > Accounts.
  teams=$({ defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier 2>/dev/null ||
    defaults read com.apple.dt.Xcode IDEProvisioningTeams 2>/dev/null; } |
    sed -nE 's/.*teamID = "?([A-Z0-9]{10})"?;.*/\1/p' | sort -u)
  if [[ $(wc -w <<<"$teams") -eq 1 ]]; then
    team=$teams
  else
    echo "Teams found in Xcode: ${teams:-none}"
    echo "Add your Apple Account in Xcode > Settings > Accounts, then run: scripts/setup.sh TEAM_ID"
    exit 1
  fi
fi
[[ "$team" =~ ^[A-Z0-9]{10}$ ]] || { echo "A team id has 10 letters and digits: $team"; exit 1; }
cat >Local.xcconfig <<CONFIG
// Written by scripts/setup.sh. An identifier belongs to one team only, so it holds the team.
DEVELOPMENT_TEAM = $team
CODE_SIGN_STYLE = Automatic
LIFTTRACKER_ID = io.github.lifttracker.$(tr '[:upper:]' '[:lower:]' <<<"$team")
CONFIG
xcodegen generate --quiet
echo "Ready. Identifier: $(sed -n 's/^LIFTTRACKER_ID = //p' Local.xcconfig)"
open LiftTracker.xcodeproj
