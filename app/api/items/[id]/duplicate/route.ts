import path from "node:path";
import { NextResponse } from "next/server";
import { getItem, duplicateItem, setItemPhotoFile } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { getFile, saveItemPhoto } from "@/lib/storage";
import { thumbName } from "@/lib/photo-names";
import { parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Ctx) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const itemId = parsePositiveIntId((await params).id);
  if (itemId === null) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  const original = getItem(user.id, itemId);
  if (!original) return NextResponse.json({ error: "Item not found" }, { status: 404 });

  let item = duplicateItem(user.id, itemId);
  if (!item) return NextResponse.json({ error: "Failed to duplicate item" }, { status: 500 });

  // Give the copy its own photo file so deleting one item never breaks the other.
  // (Reference-counted deletion still protects us if the copy fails.)
  if (original.photoPath) {
    try {
      const source = path.basename(original.photoPath);
      const file = await getFile(source);
      if (file) {
        const ext = path.extname(original.photoPath).replace(".", "") || "jpg";
        const thumbKey = thumbName(source);
        const thumb = thumbKey
          ? await getFile(thumbKey).catch((err) => {
              console.warn("[photos] Could not copy a small copy:", err);
              return null;
            })
          : null;
        const filename = await saveItemPhoto({
          ownerId: user.id,
          subject: item.id,
          ext,
          buffer: file.buffer,
          contentType: file.contentType || "application/octet-stream",
          thumb: thumb?.buffer ?? null,
          thumbContentType: thumbKey?.endsWith(".thumb.webp") ? "image/webp" : "image/jpeg",
        });
        item = setItemPhotoFile(user.id, item.id, filename) ?? item;
      }
    } catch (err) {
      console.warn("Could not copy photo for duplicated item:", err);
    }
  }
  return NextResponse.json({ ok: true, item });
}
