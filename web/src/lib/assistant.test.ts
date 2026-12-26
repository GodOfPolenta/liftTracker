// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { connectCommand } from "./assistant";

test("the command for oneself", () => {
  expect(connectCommand("https://gym.example", "lt_x")).toBe('claude mcp add --transport http --scope user lifttracker https://gym.example/mcp --header "Authorization: Bearer lt_x"');
});

test("the command for someone else names them, and nothing in a name reaches the shell", () => {
  const command = connectCommand("https://gym.example", "lt_x", { id: "0a1b2c3d-1", name: 'Zoë "$(rm)" D\'A' });
  expect(command).toContain(" lifttracker-zoe-rm-d-a https://");
  expect(command).toContain('--header "X-Person: 0a1b2c3d-1"');
  expect(connectCommand("x", "t", { id: "0a1b2c3d-1", name: "李" })).toContain(" lifttracker-0a1b2c3d ");
});
