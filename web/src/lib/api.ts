// SPDX-License-Identifier: AGPL-3.0-or-later
import { LOCAL_TOKEN } from "./local";
import { otherHeader } from "./other";
import type { AnimationGear, AnimationStyle, FigureModel } from "./types";

// The only place that talks to the backend (docs/api.md).

export class ApiFailure extends Error {
  constructor(
    public status: number | null,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** The code of an error that does not come from the server: it always answers with JSON. */
export const NOT_JSON = "not_json";

export interface ApiResult<T> {
  status: number;
  body: T;
  etag: string | null;
}

let inPage: ((method: string, path: string) => unknown) | null = null;
let mediaInPage: ((id: string, view?: MediaView, gear?: AnimationGear, model?: FigureModel) => Promise<FetchedMedia | null>) | null = null;

/** Without a server the page answers itself; null is for what it cannot do (docs/local-mode.md). */
export function answerInPage(answer: typeof inPage, media: typeof mediaInPage): void {
  inPage = answer;
  mediaInPage = media;
}

export async function request<T>(
  /** Null only for what a device asks before it is connected (docs/api.md, "Access"). */
  token: string | null,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
  /** Gives up after this long: away from home the server's address may never answer at all. */
  timeoutMs?: number,
): Promise<ApiResult<T>> {
  if (token === LOCAL_TOKEN) {
    const found = inPage?.(method, path) ?? null;
    if (found === null) throw new ApiFailure(404, "needs_server", "only a server can do this");
    return { status: 200, body: found as T, etag: null };
  }
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(token === null ? {} : { Authorization: `Bearer ${token}`, ...otherHeader() }),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ApiFailure(null, "offline", "the server cannot be reached");
  }
  if (response.status === 304) return { status: 304, body: undefined as T, etag: response.headers.get("ETag") };
  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }
  if (!response.ok) {
    const error = (parsed ?? {}) as { error?: string; message?: string };
    throw new ApiFailure(response.status, error.error ?? (parsed === null ? NOT_JSON : "http_error"), error.message ?? response.statusText);
  }
  return { status: response.status, body: parsed as T, etag: response.headers.get("ETag") };
}

export interface ImportReport {
  dry_run: boolean;
  workouts: number;
  new: number;
  already_present: number;
  sets: number;
  first_started_at: string | null;
  last_started_at: string | null;
  skipped_rows: number;
  exercises: { title: string; sets: number; exercise_id: string; name: string; matched: boolean }[];
}

/** Sends a history file exported by another app; with dryRun nothing is stored (docs/api.md, "Import"). */
export async function importHistory(token: string, file: Blob, timeZone: string, dryRun: boolean): Promise<ImportReport> {
  const query = `time_zone=${encodeURIComponent(timeZone)}&dry_run=${dryRun}`;
  let response: Response;
  try {
    response = await fetch(`/api/v1/import/workouts-csv?${query}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "text/csv" },
      body: file,
    });
  } catch {
    throw new ApiFailure(null, "offline", "the server cannot be reached");
  }
  const parsed = (await response.json().catch(() => null)) as (ImportReport & { error?: string; message?: string }) | null;
  if (!response.ok || parsed === null) {
    throw new ApiFailure(response.status, parsed?.error ?? "http_error", parsed?.message ?? response.statusText);
  }
  return parsed;
}

/** Everything the server holds of this person, as a ZIP file (docs/api.md, "Leaving"). */
export async function exportData(token: string): Promise<Blob> {
  try {
    const response = await fetch("/api/v1/me/export", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!response.ok) throw new ApiFailure(response.status, "http_error", response.statusText);
    return await response.blob();
  } catch (e) {
    throw e instanceof ApiFailure ? e : new ApiFailure(null, "offline", "the server cannot be reached");
  }
}

export type MediaView = "front" | "back";

/** A shipped animation says which side it shows and which sides exist; other media carry neither. */
export interface FetchedMedia {
  blob: Blob;
  view: MediaView | null;
  views: MediaView[];
}

export async function fetchMedia(token: string, ref: string, view?: MediaView, style?: AnimationStyle, gear?: AnimationGear, model?: FigureModel): Promise<FetchedMedia | null> {
  if (token === LOCAL_TOKEN) return (await mediaInPage?.(ref, view, gear, model)) ?? null;
  try {
    const query = new URLSearchParams({ ...(view && { view }), ...(style && { style }), ...(gear && { gear }), ...(model && { model }) }).toString();
    const response = await fetch(`/api/v1/media/${encodeURIComponent(ref)}${query && `?${query}`}`, {
      headers: { Authorization: `Bearer ${token}`, ...otherHeader() },
    });
    if (!response.ok) return null;
    const sides = (value: string | null) => (value ?? "").split(",").filter((v): v is MediaView => v === "front" || v === "back");
    return { blob: await response.blob(), view: sides(response.headers.get("X-Media-View"))[0] ?? null, views: sides(response.headers.get("X-Media-Views")) };
  } catch {
    return null;
  }
}
