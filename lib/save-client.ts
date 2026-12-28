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
