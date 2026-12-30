/**
 * Remove generic white backgrounds from an account's existing item photos.
 *
 *   node scripts/remove-white-backgrounds.mjs --email user@example.com
 *   node scripts/remove-white-backgrounds.mjs --email user@example.com --apply
 *
 * Add --redo to put cutouts made earlier back on white and cut them out again,
 * which clears the pale patch older ones have where a shadow was.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { getUserByEmail, listItems, setItemPhotoFile } from "../lib/db.ts";
import { getFile, saveItemPhoto, trashPhoto } from "../lib/storage.ts";
import { removeWhiteBackground } from "../lib/background-removal.ts";

const MIME = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  heic: "image/heic",
};

/**
 * Iterate over every item photo belonging to `email` (ordered by item id) and
 * remove white backgrounds. Dry-run by default; pass `apply: true` to persist
 * the transparent WebP cutouts and trash replaced files. `redo: true` handles only
 * our own earlier cutouts (`-tw.webp`), never a transparent picture someone uploaded.
 */
export async function backfillUserItemPhotos(email, { apply = false, redo = false, log = console.log } = {}) {
  const user = getUserByEmail(email);
  if (!user) throw new Error(`User not found: ${email}`);

  const items = listItems(user.id)
    .filter((item) => typeof item.photoPath === "string" && item.photoPath.trim().length > 0)
    .sort((a, b) => a.id - b.id);

  let processed = 0;
  let updated = 0;
  let errors = 0;
  const skipped = {};
  const skip = (reason) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
  };

  for (const item of items) {
    const oldPhotoPath = item.photoPath;
    const key = path.basename(oldPhotoPath);
    if (redo && !key.endsWith("-tw.webp")) {
      skip("not_a_cutout");
      continue;
    }
    try {
      const file = await getFile(key);
      if (!file) {
        skip("missing");
        log(`skip item #${item.id} (${item.name}): missing file ${key}`);
        continue;
      }

      const origExt = path.extname(key).replace(".", "").toLowerCase() || "jpg";
      const origContentType = file.contentType || MIME[origExt] || "application/octet-stream";
      const source = redo ? await sharp(file.buffer).flatten({ background: "#ffffff" }).png().toBuffer() : file.buffer;
      const res = await removeWhiteBackground(source, origExt, origContentType);
      if (!res.changed) {
        skip(res.reason);
        log(`skip item #${item.id} (${item.name}): ${res.reason}`);
        continue;
      }

      processed++;
      if (apply) {
        const newFilename = await saveItemPhoto({
          ownerId: user.id,
          subject: item.id,
          ext: "webp",
          buffer: res.buffer,
          contentType: "image/webp",
          thumb: res.thumb,
          thumbContentType: "image/webp",
        });
        setItemPhotoFile(user.id, item.id, newFilename);
        await trashPhoto(oldPhotoPath, user.id);
        updated++;
        log(`updated item #${item.id} (${item.name}): ${oldPhotoPath} -> ${newFilename}`);
      } else {
        log(`would update item #${item.id} (${item.name}): ${oldPhotoPath} -> webp (${res.buffer.length} bytes)`);
      }
    } catch (err) {
      errors++;
      log(`error item #${item.id} (${item.name}): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return {
    userId: user.id,
    email: user.email,
    total: items.length,
    processed,
    updated,
    skipped,
    errors,
  };
}

function parseArgs(argv) {
  let email = "";
  let apply = false;
  let redo = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--apply") {
      apply = true;
    } else if (arg === "--redo") {
      redo = true;
    } else if (arg === "--email") {
      if (i + 1 >= argv.length) throw new Error("Missing value for --email");
      email = argv[++i];
    } else if (arg.startsWith("--email=")) {
      email = arg.slice("--email=".length);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!email.trim()) {
    throw new Error("Usage: node scripts/remove-white-backgrounds.mjs --email <addr> [--redo] [--apply]");
  }
  return { email: email.trim(), apply, redo };
}

async function run() {
  const { email, apply, redo } = parseArgs(process.argv.slice(2));
  const summary = await backfillUserItemPhotos(email, { apply, redo });
  console.log(
    `Summary (${apply ? "apply" : "dry-run"}): user=${summary.email} (id=${summary.userId}), ` +
      `total=${summary.total}, processed=${summary.processed}, updated=${summary.updated}, ` +
      `skipped=${JSON.stringify(summary.skipped)}, errors=${summary.errors}`
  );
  if (summary.errors > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
