import { NextResponse } from "next/server";
import { getItem, updateItem } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { saveItemPhoto, trashPhoto } from "@/lib/storage";
import { isThumb, THUMB_MAX_BYTES } from "@/lib/photo-names";
import { parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["image/avif", "avif"],
  ["image/heic", "heic"],
]);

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

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data" }, { status: 400 });
  }

  const file = form.get("photo");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file in field \"photo\"" }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "Uploaded file is empty" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File too large (max 10 MB)" }, { status: 413 });
  }
  const ext = ALLOWED.get(file.type);
  if (!ext) {
    return NextResponse.json(
      { error: `Unsupported type ${file.type}. Allowed: ${[...ALLOWED.keys()].join(", ")}` },
      { status: 415 }
    );
  }

  // A small copy that does not pass the checks is ignored.
  let thumb: Buffer | null = null;
  const small = form.get("thumb");
  if (small instanceof File && small.size <= THUMB_MAX_BYTES) {
    const candidate = Buffer.from(await small.arrayBuffer());
    if (isThumb(candidate)) thumb = candidate;
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const filename = await saveItemPhoto({
    ownerId: user.id,
    itemId,
    ext,
    buffer: bytes,
    contentType: file.type,
    thumb,
  });

  const updated = updateItem(user.id, itemId, { photoPath: filename });

  // Remove the previous photo (unless a duplicate still points at it).
  if (item.photoPath && item.photoPath !== filename) {
    await trashPhoto(item.photoPath, user.id);
  }
  return NextResponse.json({ item: updated, photoPath: filename, bytes: bytes.length });
}
