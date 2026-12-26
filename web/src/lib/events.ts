// SPDX-License-Identifier: AGPL-3.0-or-later
// Events for home automations (docs/automations.md): sent once, and nobody waits for them.

import { request } from "./api";

export type HomeEvent = "workout.started" | "workout.ended";

export function reportEvent(token: string | null, event: HomeEvent): void {
  if (!token) return;
  // Offline, or a server that does not know events: an event is not worth a message or a retry.
  request(token, "POST", "/api/v1/events", { event }).catch(() => undefined);
}
