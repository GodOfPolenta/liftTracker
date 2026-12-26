// SPDX-License-Identifier: AGPL-3.0-or-later

/** Letters and digits only, so that a name can be part of a command. */
export function slug(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** The command that connects Claude Code to this server (docs/mcp.md), for oneself or for someone one coaches. */
export function connectCommand(origin: string, token: string, person?: { id: string; name: string }): string {
  const name = person ? `lifttracker-${slug(person.name) || person.id.slice(0, 8)}` : "lifttracker";
  const headers = [`Authorization: Bearer ${token}`, ...(person ? [`X-Person: ${person.id}`] : [])];
  return [`claude mcp add --transport http --scope user ${name} ${origin}/mcp`, ...headers.map((h) => `--header "${h}"`)].join(" ");
}
