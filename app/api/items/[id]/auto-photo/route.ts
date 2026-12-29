import { NextResponse } from "next/server";
import { checkRateLimit, getAutoPhotoKey, getItem, saveAutoPhoto, setAutoPhotoKey } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { autoPhotoConfig, downloadPhoto, findPhoto, photoQueries, photoQueryKey } from "@/lib/auto-photo";
import { removeWhiteBackground } from "@/lib/background-removal";
import { deleteFile, saveFile, saveItemPhoto, trashPhoto } from "@/lib/storage";
import { parsePositiveIntId } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_DAILY_LIMIT = 200;

type Ctx = { params: Promise<{ id: string }> };

/** Every outcome is HTTP 200: finding nothing is normal, never a user error. */
const reply = (status: "disabled" | "kept" | "unchanged" | "unavailable" | "none") => NextResponse.json({ status });

/** Find an openly licensed photo for an item that has none (or an automatic one). */
export async function POST(_req: Request, { params }: Ctx) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const itemId = parsePositiveIntId((await params).id);
  if (itemId === null) return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  const item = getItem(user.id, itemId);
  if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });

  const cfg = autoPhotoConfig();
  if (!cfg || !user.autoPhotos) return reply("disabled");
  if (item.photoPath && item.photoSource !== "auto") return reply("kept");

  const key = photoQueryKey(item.name, item.brand);
  if (photoQueries(item.name, item.brand).length === 0 || key === getAutoPhotoKey(user.id, item.id)) {
    return reply("unchanged");
  }

  const configured = Number(process.env.OPENVERSE_DAILY_LIMIT);
  const dailyLimit = Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_DAILY_LIMIT;
  if (
    !checkRateLimit(`autophoto:user:${user.id}`, 30, 3600).allowed ||
    !checkRateLimit("autophoto:all", dailyLimit, 86400).allowed
  ) {
    return reply("unavailable");
  }

  const result = await findPhoto(item.name, item.brand, cfg);
  if (result.outcome === "unavailable") {
    console.warn(`[auto-photo] search unavailable: ${result.reason}`);
    return reply("unavailable");
  }
  if (result.outcome === "none") {
    setAutoPhotoKey(user.id, item.id, key);
    return reply("none");
  }

  const file = await downloadPhoto(result.photo.id);
  if (!file) return reply("unavailable");

  const processed = await removeWhiteBackground(file.buffer, file.ext, file.contentType);
  let filename: string;
  if (processed.changed) {
    filename = await saveItemPhoto({
      ownerId: user.id,
      subject: item.id,
      ext: "webp",
      buffer: processed.buffer,
      contentType: "image/webp",
      thumb: processed.thumb,
      thumbContentType: "image/webp",
    });
  } else {
    // The u<id>- prefix is required by the photo-serving route.
    filename = `u${user.id}-item-${item.id}-${Date.now()}.${file.ext}`;
    await saveFile({ filename, buffer: file.buffer, contentType: file.contentType });
  }

  const saved = saveAutoPhoto(
    user.id,
    item.id,
    { name: item.name, brand: item.brand },
    { path: filename, credit: result.photo.credit, creditUrl: result.photo.creditUrl, key }
  );
  if (!saved) {
    await deleteFile(filename);
    return reply("kept");
  }
  if (saved.previousPath && saved.previousPath !== filename) await trashPhoto(saved.previousPath, user.id);
  return NextResponse.json({ status: "added", item: saved.item });
}
