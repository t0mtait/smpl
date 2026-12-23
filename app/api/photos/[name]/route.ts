import { NextResponse } from "next/server";
import path from "node:path";
import { getItemByPhotoPath } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { getFile, StorageUnavailableError } from "@/lib/storage";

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

/** Serve an uploaded item photo — only to the account that owns the item. */
export async function GET(_req: Request, { params }: Ctx) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { name } = await params;
  // basename() defeats any path traversal attempt in the URL.
  const safe = path.basename(name);
  // Defense in depth: files are named u<ownerId>-...; never serve another
  // account's file even if some row somehow references it.
  const prefixed = /^u(\d+)-/.exec(safe);
  if (prefixed && Number(prefixed[1]) !== user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  // The filename alone is not authorization — confirm the signed-in account
  // owns the item this photo belongs to, or is the user's avatar.
  const isAvatar = user.avatarPath === safe || safe.startsWith(`u${user.id}-avatar-`);
  const item = isAvatar ? null : getItemByPhotoPath(user.id, safe);
  if (!isAvatar && !item) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ext = safe.split(".").pop()?.toLowerCase() ?? "";
  
  let fileData: Awaited<ReturnType<typeof getFile>>;
  try {
    fileData = await getFile(safe);
  } catch (err) {
    if (!(err instanceof StorageUnavailableError)) throw err;
    console.warn(`[photos] ${err.message}:`, err.cause);
    return NextResponse.json(
      { error: "Storage unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (!fileData) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const contentType = fileData.contentType || MIME[ext] || "application/octet-stream";
  return new NextResponse(new Uint8Array(fileData.buffer), {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
