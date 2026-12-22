// SPDX-License-Identifier: AGPL-3.0-or-later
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

export interface ApiResult<T> {
  status: number;
  body: T;
  etag: string | null;
}

export async function request<T>(
  token: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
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
    throw new ApiFailure(response.status, error.error ?? "http_error", error.message ?? response.statusText);
  }
  return { status: response.status, body: parsed as T, etag: response.headers.get("ETag") };
}

export async function fetchMedia(token: string, ref: string): Promise<Blob | null> {
  try {
    const response = await fetch(`/api/v1/media/${encodeURIComponent(ref)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return response.ok ? await response.blob() : null;
  } catch {
    return null;
  }
}
