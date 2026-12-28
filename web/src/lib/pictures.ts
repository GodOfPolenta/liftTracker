// SPDX-License-Identifier: AGPL-3.0-or-later
// Pictures for the assistant (docs/assistant.md, "Pictures"): drawn again, smaller, so that the file says nothing else.

export const MAX_PICTURES = 4;
const MAX_SIDE = 2000;
const MAX_BYTES = 1_400_000;

export interface Picture {
  /** The JPEG in base64, as the server takes it. */
  data: string;
  /** To show it here. */
  url: string;
}

/** The size a picture is sent with: never larger than it is. */
export function fitted(width: number, height: number, most = MAX_SIDE): [number, number] {
  const by = Math.min(1, most / Math.max(width, height));
  return [Math.max(1, Math.round(width * by)), Math.max(1, Math.round(height * by))];
}

/** Rejects when the browser cannot open the file as a picture. */
export async function pictureOf(file: Blob): Promise<Picture> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    for (const [side, quality] of [[MAX_SIDE, 0.85], [MAX_SIDE, 0.6], [1400, 0.6]] as const) {
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = fitted(image.width, image.height, side);
      const pen = canvas.getContext("2d")!;
      // A JPEG has no transparency: without this it would turn black.
      pen.fillStyle = "#fff";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(image, 0, 0, canvas.width, canvas.height);
      const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      if (jpeg && jpeg.type === "image/jpeg" && jpeg.size <= MAX_BYTES) return { data: await base64(jpeg), url: URL.createObjectURL(jpeg) };
    }
  } finally {
    image.close();
  }
  throw new Error("this picture cannot be made small enough");
}

function base64(blob: Blob): Promise<string> {
  return new Promise((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done((reader.result as string).split(",")[1]!);
    reader.onerror = () => failed(reader.error);
    reader.readAsDataURL(blob);
  });
}
