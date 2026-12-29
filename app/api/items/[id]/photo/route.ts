import { NextResponse } from "next/server";
import { getItem, updateItem } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { saveItemPhoto, trashPhoto } from "@/lib/storage";
import { removeWhiteBackground } from "@/lib/background-removal";
import { readPhotoUpload } from "@/lib/photo-upload";
import { parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Upload (or replace) an item photo. Multipart form field name: "photo", and
 * optionally "thumb", a small JPEG copy for lists.
 */
export async function POST(req: Request, { params }: Ctx) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const itemId = parsePositiveIntId((await params).id);
  if (itemId === null) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  const item = getItem(user.id, itemId);
  if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });

  const upload = await readPhotoUpload(req);
  if (!upload.ok) return NextResponse.json({ error: upload.error }, { status: upload.status });
  const { ext, buffer, contentType, thumb } = upload.photo;
  const processed = await removeWhiteBackground(buffer, ext, contentType);
  const finalBuffer = processed.changed ? processed.buffer : buffer;

  const filename = processed.changed
    ? await saveItemPhoto({
        ownerId: user.id,
        subject: itemId,
        ext: "webp",
        buffer: processed.buffer,
        contentType: "image/webp",
        thumb: processed.thumb,
        thumbContentType: "image/webp",
      })
    : await saveItemPhoto({ ownerId: user.id, subject: itemId, ext, buffer, contentType, thumb });

  const updated = updateItem(user.id, itemId, { photoPath: filename });

  // Remove the previous photo (unless a duplicate still points at it).
  if (item.photoPath && item.photoPath !== filename) {
    await trashPhoto(item.photoPath, user.id);
  }
  return NextResponse.json({ item: updated, photoPath: filename, bytes: finalBuffer.length });
}
