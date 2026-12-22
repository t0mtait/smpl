/** Which pastes count as an image. */
import { imageFromClipboard, type ClipboardLike } from "../lib/clipboard-image.ts";

let failed = 0;
function check(label: string, cond: boolean): void {
  if (!cond) failed++;
  console.log(`  ${cond ? "ok  " : "FAIL"} ${label}`);
}

const image = { type: "image/png" } as File;
const pdf = { type: "application/pdf" } as File;
const clip = (files: File[], text = ""): ClipboardLike => ({ files, getData: () => text });

check("an image outside a text field is returned", imageFromClipboard(clip([image]), false) === image);
check("an image alone inside a text field is returned", imageFromClipboard(clip([image]), true) === image);
check("text plus an image inside a text field returns null", imageFromClipboard(clip([image], "A1"), true) === null);
check("text plus an image outside a text field returns the image", imageFromClipboard(clip([image], "A1"), false) === image);
check("text only returns null", imageFromClipboard(clip([], "hello"), false) === null);
check("a PDF only returns null", imageFromClipboard(clip([pdf]), false) === null);
check("no clipboard returns null", imageFromClipboard(null, false) === null);

if (failed) process.exit(1);
console.log("clipboard: all passed");
