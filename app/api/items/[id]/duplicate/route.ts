import path from "node:path";
import { NextResponse } from "next/server";
import { getItem, duplicateItem, updateItem } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { getFile, saveFile } from "@/lib/storage";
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
      const file = await getFile(path.basename(original.photoPath));
      if (file) {
        const ext = path.extname(original.photoPath).replace(".", "") || "jpg";
        const filename = `u${user.id}-item-${item.id}-${Date.now()}.${ext}`;
        await saveFile({
          filename,
          buffer: file.buffer,
          contentType: file.contentType || "application/octet-stream",
        });
        item = updateItem(user.id, item.id, { photoPath: filename }) ?? item;
      }
    } catch (err) {
      console.warn("Could not copy photo for duplicated item:", err);
    }
  }
  return NextResponse.json({ ok: true, item });
}
