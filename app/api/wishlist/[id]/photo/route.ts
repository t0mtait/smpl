import { NextResponse } from "next/server";
import { getWishlistItem, updateWishlistItem } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { saveItemPhoto, trashPhoto } from "@/lib/storage";
import { removeWhiteBackground } from "@/lib/background-removal";
import { readPhotoUpload } from "@/lib/photo-upload";
import { parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Upload (or replace) a wish's photo. Multipart form field name: "photo", and
 * optionally "thumb", a small JPEG copy for lists.
 */
export async function POST(req: Request, { params }: Ctx) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const id = parsePositiveIntId((await params).id);
  if (id === null) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  if (!getWishlistItem(user.id, id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const upload = await readPhotoUpload(req);
  if (!upload.ok) return NextResponse.json({ error: upload.error }, { status: upload.status });
  const { ext, buffer, contentType, thumb } = upload.photo;
  const processed = await removeWhiteBackground(buffer, ext, contentType);
  const finalBuffer = processed.changed ? processed.buffer : buffer;

  const filename = processed.changed
    ? await saveItemPhoto({
        ownerId: user.id,
        subject: `w${id}`,
        ext: "webp",
        buffer: processed.buffer,
        contentType: "image/webp",
        thumb: processed.thumb,
        thumbContentType: "image/webp",
      })
    : await saveItemPhoto({ ownerId: user.id, subject: `w${id}`, ext, buffer, contentType, thumb });

  // Read again: the wish may have changed or gone while the upload ran.
  const previous = getWishlistItem(user.id, id);
  const item = previous ? updateWishlistItem(user.id, id, { photoPath: filename }) : null;
  if (!previous || !item) {
    await trashPhoto(filename, user.id);
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (previous.photoPath) await trashPhoto(previous.photoPath, user.id);
  return NextResponse.json({ item, photoPath: filename, bytes: finalBuffer.length });
}
