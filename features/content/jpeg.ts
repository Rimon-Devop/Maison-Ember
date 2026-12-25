/** Largest file the database accepts. */
export const PHOTO_BYTES = 700_000;
const LONGEST_SIDE = 1600;

/**
 * Removes everything around the picture itself, such as the place, time and camera. The database
 * refuses files that still contain any of it.
 */
export function plainJpeg(file: Uint8Array): Uint8Array {
  if (file[0] !== 0xff || file[1] !== 0xd8) throw new Error("not a JPEG");
  const kept: Uint8Array[] = [file.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= file.length) {
    const marker = file[at + 1] ?? 0;
    if (file[at] !== 0xff) throw new Error("broken JPEG");
    if (marker === 0xda) {
      kept.push(file.subarray(at));
      return concat(kept);
    }
    const end = at + 2 + (file[at + 2] ?? 0) * 256 + (file[at + 3] ?? 0);
    const extra = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!extra) kept.push(file.subarray(at, end));
    at = end;
  }
  throw new Error("broken JPEG");
}

function concat(parts: Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

/** Shrinks a picture in the browser and returns it as base64, or null when it is not a picture. */
export async function preparePhoto(file: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;
  const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.84, 0.7, 0.5]) {
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, "image/jpeg", quality),
    );
    if (!blob) return null;
    const plain = plainJpeg(new Uint8Array(await blob.arrayBuffer()));
    if (plain.length > PHOTO_BYTES) continue;
    let text = "";
    for (let at = 0; at < plain.length; at += 0x8000) {
      text += String.fromCharCode(...plain.subarray(at, at + 0x8000));
    }
    return btoa(text);
  }
  return null;
}
