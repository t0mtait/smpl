import { itemPhotoForm } from "./image-compression.ts";

export type SaveResult = { ok: true; data: any } | { ok: false; error: string; status?: number };

/** A write the page does not wait for. Never throws. */
export async function sendJson(
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  url: string,
  body: unknown,
  failure: string
): Promise<SaveResult> {
  const text = body === undefined ? undefined : JSON.stringify(body);
  try {
    const res = await fetch(url, {
      method,
      ...(text === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: text }),
      // Finish the save even if the tab closes. Browsers cap these at 64 KB.
      keepalive: (text?.length ?? 0) < 15_000,
    });
    const data = await res.json().catch(() => ({}));
    return res.ok ? { ok: true, data } : { ok: false, error: data.error ?? failure, status: res.status };
  } catch {
    return { ok: false, error: `${failure} Check your connection.` };
  }
}

export type PhotoResult<T> = { item: T } | { error: string };

/** Compress a photo and upload it to `url`. Never throws. */
export async function uploadPhoto<T>(url: string, file: File): Promise<PhotoResult<T>> {
  let form: FormData;
  try {
    form = await itemPhotoForm(file);
  } catch {
    return { error: "Could not process that image." };
  }
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", body: form });
  } catch {
    return { error: "Network error. Try again." };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.item) return { error: data.error ?? "Photo upload failed." };
  return { item: data.item as T };
}
