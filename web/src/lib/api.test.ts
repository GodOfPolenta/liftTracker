// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, expect, test, vi } from "vitest";
import { NOT_JSON, request } from "./api";

afterEach(() => vi.unstubAllGlobals());

const answer = (status: number, body: string) => vi.stubGlobal("fetch", async () => new Response(body, { status }));

test("an answer of some other device is told apart from one of the server", async () => {
  answer(404, "<html>router</html>");
  await expect(request("t", "PUT", "/api/v1/workouts/1", {})).rejects.toMatchObject({ status: 404, code: NOT_JSON });
  answer(422, '{"detail":[]}');
  await expect(request("t", "PUT", "/api/v1/workouts/1", {})).rejects.toMatchObject({ status: 422, code: "http_error" });
  answer(409, '{"error":"stale","message":"newer"}');
  await expect(request("t", "PUT", "/api/v1/workouts/1", {})).rejects.toMatchObject({ status: 409, code: "stale" });
});

test("a server that never answers is out of reach", async () => {
  vi.stubGlobal("fetch", (_: string, init: RequestInit) => new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("timeout")))));
  await expect(request("t", "GET", "/api/v1/me", undefined, {}, 20)).rejects.toMatchObject({ status: null, code: "offline" });
});
