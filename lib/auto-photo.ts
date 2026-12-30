/**
 * Finds an openly licensed photo for an item on Openverse, and stores
 * downloaded auto-photos (removing white backgrounds when applicable).
 *
 * `fetchImpl` is injected so tests never touch the network. Only fixed paths
 * are ever requested, all on api.openverse.org, so a search result can never
 * steer the server to another address.
 */
import { removeWhiteBackground } from "./background-removal.ts";
import { saveFile, saveItemPhoto } from "./storage.ts";

const API = "https://api.openverse.org/v1";
const USER_AGENT = "smpl/1.0 (+https://gosmpl.app)";
const TIMEOUT_MS = 8000;
export const MAX_AUTO_PHOTO_BYTES = 5 * 1024 * 1024;

const PHOTO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface AutoPhotoConfig {
  clientId: string;
  clientSecret: string;
}

export interface FoundPhoto {
  id: string;
  credit: string;
  creditUrl: string;
}

export type FindPhotoResult =
  | { outcome: "found"; photo: FoundPhoto }
  /** The search worked and nothing matched. Safe to remember. */
  | { outcome: "none" }
  /** Rate limited, offline or rejected. Must be retried another time. */
  | { outcome: "unavailable"; reason: string };

/** Null unless both credentials are set: the feature is then switched off. */
export function autoPhotoConfig(
  env: Record<string, string | undefined> = process.env
): AutoPhotoConfig | null {
  const clientId = env.OPENVERSE_CLIENT_ID?.trim();
  const clientSecret = env.OPENVERSE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

const STOP = new Set(["the", "and", "for", "with", "an", "of", "in", "my", "copy"]);

function tokens(text: string): string[] {
  const words = text.normalize("NFKD").toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const kept = words
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
  return [...new Set(kept)];
}

/** Identifies a search. An item is searched again only when this changes. */
export function photoQueryKey(name: string, brand: string): string {
  return `${tokens(brand).join(" ")}|${tokens(name).join(" ")}`;
}

/** At most two searches: the full text, then a shorter one for long names. */
export function photoQueries(name: string, brand: string): string[] {
  const b = tokens(brand);
  const n = tokens(name).filter((t) => !b.includes(t));
  if (b.length + n.length === 0) return [];
  const out = [[...b, ...n].join(" ")];
  if (n.length >= 3) out.push([...b, n[0], n[n.length - 1]].join(" "));
  return out;
}

export interface OpenverseImage {
  id?: unknown;
  title?: unknown;
  creator?: unknown;
  license?: unknown;
  license_version?: unknown;
  foreign_landing_url?: unknown;
  mature?: unknown;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The best title match, or null. A brand, when given, must appear in the
 * title, along with 60% of the name. No photo beats a wrong photo.
 */
export function pickPhoto(results: OpenverseImage[], name: string, brand: string): FoundPhoto | null {
  const b = tokens(brand);
  const n = tokens(name).filter((t) => !b.includes(t));
  if (b.length + n.length === 0) return null;
  let best: OpenverseImage | null = null;
  let bestScore = 0;
  for (const r of results) {
    if (typeof r.id !== "string" || !UUID.test(r.id) || r.mature === true) continue;
    const t = tokens(typeof r.title === "string" ? r.title : "");
    if (t.length === 0) continue;
    const brandHits = b.filter((x) => t.includes(x)).length;
    const nameHits = n.filter((x) => t.includes(x)).length;
    if (b.length > 0 && brandHits === 0) continue;
    if (n.length > 0 && nameHits < Math.ceil(n.length * 0.6)) continue;
    const hits = brandHits + nameHits;
    const score = (2 * hits) / (b.length + n.length) + hits / t.length;
    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  if (!best) return null;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const title = text(best.title, 120) || "Untitled";
  const creator = text(best.creator, 80) || "unknown creator";
  const code = text(best.license, 20).toLowerCase();
  const version = text(best.license_version, 10);
  const license =
    code === "cc0" ? "CC0" : code === "pdm" ? "Public domain" : `CC ${code.toUpperCase()} ${version}`.trim();
  return {
    id: String(best.id),
    credit: `“${title}” by ${creator}, ${license}, via Openverse`,
    creditUrl: text(best.foreign_landing_url, 500),
  };
}

let cachedToken: { value: string; clientId: string; expiresAt: number } | null = null;
let pausedUntil = 0;

/** Test hook: forget the token and any rate-limit pause. */
export function resetAutoPhotoState(): void {
  cachedToken = null;
  pausedUntil = 0;
}

function noteRateLimit(res: Response): void {
  const seconds = Number(res.headers.get("retry-after"));
  const wait = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 86_400) : 3600;
  pausedUntil = Date.now() + wait * 1000;
}

async function getToken(cfg: AutoPhotoConfig, fetchImpl: FetchLike): Promise<string | null> {
  if (cachedToken && cachedToken.clientId === cfg.clientId && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }
  const res = await fetchImpl(`${API}/auth_tokens/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": USER_AGENT },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
    }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 429) noteRateLimit(res);
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
  if (typeof data.access_token !== "string") return null;
  const ttl = Number(data.expires_in) || 3600;
  cachedToken = {
    value: data.access_token,
    clientId: cfg.clientId,
    expiresAt: Date.now() + Math.max(60, ttl - 300) * 1000,
  };
  return cachedToken.value;
}

export async function findPhoto(
  name: string,
  brand: string,
  cfg: AutoPhotoConfig,
  fetchImpl: FetchLike = fetch
): Promise<FindPhotoResult> {
  if (Date.now() < pausedUntil) return { outcome: "unavailable", reason: "rate_limited" };
  try {
    const token = await getToken(cfg, fetchImpl);
    if (!token) return { outcome: "unavailable", reason: "auth_failed" };
    for (const q of photoQueries(name, brand)) {
      const params = new URLSearchParams({
        q,
        page_size: "10",
        license_type: "commercial,modification",
        mature: "false",
      });
      const res = await fetchImpl(`${API}/images/?${params}`, {
        headers: { Authorization: `Bearer ${token}`, "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 429) {
        noteRateLimit(res);
        return { outcome: "unavailable", reason: "rate_limited" };
      }
      if (res.status === 401) cachedToken = null;
      if (!res.ok) return { outcome: "unavailable", reason: `search_${res.status}` };
      const data = (await res.json()) as { results?: unknown };
      const results = Array.isArray(data.results) ? (data.results as OpenverseImage[]) : [];
      const photo = pickPhoto(results, name, brand);
      if (photo) return { outcome: "found", photo };
    }
    return { outcome: "none" };
  } catch (err) {
    return { outcome: "unavailable", reason: err instanceof Error ? err.name : "error" };
  }
}

/** Download the Openverse-hosted thumbnail. Null when it is not a usable image. */
export async function downloadPhoto(
  id: string,
  fetchImpl: FetchLike = fetch
): Promise<{ buffer: Buffer; contentType: string; ext: string } | null> {
  if (!UUID.test(id)) return null;
  try {
    const res = await fetchImpl(`${API}/images/${id}/thumb/`, {
      headers: { "User-Agent": USER_AGENT },
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const ext = PHOTO_EXT[contentType];
    if (!ext || Number(res.headers.get("content-length")) > MAX_AUTO_PHOTO_BYTES) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0 || buffer.length > MAX_AUTO_PHOTO_BYTES) return null;
    return { buffer, contentType, ext };
  } catch {
    return null;
  }
}

/**
 * Store a downloaded auto-photo for an item, removing a white background when
 * detected so the item gets a `-tw.webp` cutout and transparent `.thumb.webp`.
 */
export async function storeAutoPhoto(
  ownerId: number,
  itemId: number,
  file: { buffer: Buffer; ext: string; contentType: string }
): Promise<string> {
  const processed = await removeWhiteBackground(file.buffer, file.ext, file.contentType);
  if (processed.changed) {
    return saveItemPhoto({
      ownerId,
      subject: itemId,
      ext: "webp",
      buffer: processed.buffer,
      contentType: "image/webp",
      thumb: processed.thumb,
      thumbContentType: "image/webp",
    });
  }
  // The u<id>- prefix is required by the photo-serving route.
  const filename = `u${ownerId}-item-${itemId}-${Date.now()}.${file.ext}`;
  await saveFile({ filename, buffer: file.buffer, contentType: file.contentType });
  return filename;
}
