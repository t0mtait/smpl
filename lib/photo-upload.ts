/** The checks on an uploaded photo. No `next/server`, so tests can load it. */
import { isThumb, THUMB_MAX_BYTES } from "./photo-names.ts";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["image/avif", "avif"],
  ["image/heic", "heic"],
]);

export interface PhotoUpload {
  ext: string;
  buffer: Buffer;
  contentType: string;
  /** The small copy, already checked, or null. */
  thumb: Buffer | null;
}

/** Reads the form fields "photo" and, optionally, "thumb". */
export async function readPhotoUpload(
  req: Request
): Promise<{ ok: true; photo: PhotoUpload } | { ok: false; status: 400 | 413 | 415; error: string }> {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return { ok: false, status: 400, error: "Expected multipart/form-data" };
  }

  const file = form.get("photo");
  if (!(file instanceof File)) {
    return { ok: false, status: 400, error: "No file in field \"photo\"" };
  }
  if (file.size === 0) {
    return { ok: false, status: 400, error: "Uploaded file is empty" };
  }
  if (file.size > MAX_BYTES) {
    return { ok: false, status: 413, error: "File too large (max 10 MB)" };
  }
  const ext = ALLOWED.get(file.type);
  if (!ext) {
    return {
      ok: false,
      status: 415,
      error: `Unsupported type ${file.type}. Allowed: ${[...ALLOWED.keys()].join(", ")}`,
    };
  }

  // A small copy that does not pass the checks is ignored.
  let thumb: Buffer | null = null;
  const small = form.get("thumb");
  if (small instanceof File && small.size <= THUMB_MAX_BYTES) {
    const candidate = Buffer.from(await small.arrayBuffer());
    if (isThumb(candidate)) thumb = candidate;
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  return { ok: true, photo: { ext, buffer, contentType: file.type, thumb } };
}
