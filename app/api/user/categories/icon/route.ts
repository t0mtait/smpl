import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { hasUserCategory, listCategoryIcons, setCategoryIcon } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { saveItemPhoto, trashPhoto } from "@/lib/storage";
import { removeWhiteBackground } from "@/lib/background-removal";
import { readPhotoUpload } from "@/lib/photo-upload";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Upload an image as the icon of ?category= and, optionally, &subcategory=.
 * The form is the same as for an item photo.
 */
export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const params = new URL(req.url).searchParams;
  const category = (params.get("category") ?? "").trim().toLowerCase();
  const subcategory = (params.get("subcategory") ?? "").trim();
  if (!hasUserCategory(user.id, category, subcategory)) {
    return NextResponse.json({ error: "Category not found" }, { status: 404 });
  }

  const upload = await readPhotoUpload(req);
  if (!upload.ok) return NextResponse.json({ error: upload.error }, { status: upload.status });
  const { ext, buffer, contentType, thumb } = upload.photo;
  const processed = await removeWhiteBackground(buffer, ext, contentType);
  const file = { ownerId: user.id, subject: `c${randomInt(1, 2 ** 40)}` as const };
  const photoPath = processed.changed
    ? await saveItemPhoto({
        ...file,
        ext: "webp",
        buffer: processed.buffer,
        contentType: "image/webp",
        thumb: processed.thumb,
        thumbContentType: "image/webp",
      })
    : await saveItemPhoto({ ...file, ext, buffer, contentType, thumb });

  const replaced = setCategoryIcon(user.id, category, subcategory, { photoPath });
  await trashPhoto(replaced, user.id);
  return NextResponse.json({ item: listCategoryIcons(user.id) });
}
