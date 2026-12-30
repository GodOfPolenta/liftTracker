// SPDX-License-Identifier: AGPL-3.0-or-later

/** The command that connects Claude Code to this server (docs/mcp.md). */
export function connectCommand(origin: string, token: string): string {
  return `claude mcp add --transport http --scope user lifttracker ${origin}/mcp --header "Authorization: Bearer ${token}"`;
}
