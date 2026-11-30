#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
#
# PreToolUse hook for the rules-checker subagent: Bash may only run
# `git diff ...` or `git log ...`, as a single command with no shell syntax.
# Exit 2 blocks the call and sends the stderr message back to the subagent.
# Fails closed: anything it cannot parse is blocked.

input=$(cat)

# Extract tool_input.command without jq (Windows Git Bash has no jq). A command
# containing quotes or backslashes is not extracted and is therefore blocked.
cmd=$(printf '%s' "$input" | tr -d '\n' |
  sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\([^"\\]*\)".*/\1/p')

deny() {
  echo "Blocked by rules-checker policy: $1. Only plain 'git diff ...' and 'git log ...' are allowed." >&2
  exit 2
}

[ -n "$cmd" ] || deny "command could not be read or contains quotes/backslashes"

case "$cmd" in
  *[\;\&\|\`\$\<\>\(\)\{\}]*) deny "shell operators are not allowed" ;;
esac

case "$cmd" in
  *--output*|*--ext-diff*|*--textconv*|*--exec*) deny "options that write files or run programs are not allowed" ;;
esac

case "$cmd" in
  "git diff"|"git diff "*|"git log"|"git log "*) exit 0 ;;
  *) deny "'$cmd' is not git diff or git log" ;;
esac
