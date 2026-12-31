// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { connectCommand } from "./assistant";

test("the command to connect", () => {
  expect(connectCommand("https://gym.example", "lt_x")).toBe('claude mcp add --transport http --scope user lifttracker https://gym.example/mcp --header "Authorization: Bearer lt_x"');
});
