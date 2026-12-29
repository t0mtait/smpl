import { NextResponse } from "next/server";
import path from "node:path";
import { ownsPhoto } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { getFile, StorageUnavailableError } from "@/lib/storage";
import { thumbName } from "@/lib/photo-names";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ name: string }> };

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  heic: "image/heic",
};

const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

const image = (buffer: Buffer, contentType: string, cacheControl: string) =>
  new NextResponse(new Uint8Array(buffer), {
    headers: { "Content-Type": contentType, "Cache-Control": cacheControl },
  });

/** Serve the small copy of an item or wish photo, or the photo itself if the copy is lost. */
export async function GET(_req: Request, { params }: Ctx) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const safe = path.basename((await params).name);
  const prefixed = /^u(\d+)-/.exec(safe);
  if (prefixed && Number(prefixed[1]) !== user.id) return notFound();
  const thumb = thumbName(safe);
  if (!thumb || !ownsPhoto(user.id, safe)) return notFound();

  const small = await getFile(thumb).catch((err) => {
    console.warn("[photos] Could not read a small copy:", err);
    return null;
  });
  if (small) {
    const smallType = thumb.endsWith(".thumb.webp") ? "image/webp" : "image/jpeg";
    return image(small.buffer, smallType, "private, max-age=31536000, immutable");
  }

  let original: Awaited<ReturnType<typeof getFile>>;
  try {
    original = await getFile(safe);
  } catch (err) {
    if (!(err instanceof StorageUnavailableError)) throw err;
    console.warn(`[photos] ${err.message}:`, err.cause);
    return NextResponse.json(
      { error: "Storage unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (!original) return notFound();
  const ext = safe.split(".").pop()?.toLowerCase() ?? "";
  return image(original.buffer, original.contentType || MIME[ext] || "application/octet-stream", "private, max-age=3600");
}
