// SPDX-License-Identifier: AGPL-3.0-or-later

/** Runs bytes through a compression stream, and gives up when more than `max` come out. */
export async function capped(through: CompressionStream | DecompressionStream, bytes: Uint8Array, max: number): Promise<Uint8Array> {
  const writer = through.writable.getWriter();
  // Its errors come out of the reader too.
  writer.write(bytes as Uint8Array<ArrayBuffer>).catch(() => {});
  writer.close().catch(() => {});
  const reader = through.readable.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new Error("too large");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
