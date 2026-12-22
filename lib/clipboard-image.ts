/** The part of DataTransfer we read, so tests can pass a plain object. */
export interface ClipboardLike {
  files: ArrayLike<File>;
  getData: (type: string) => string;
}

/**
 * The image on the clipboard, or null when this paste should be left alone.
 *
 * Copying from a spreadsheet or a document puts text AND a picture of it on
 * the clipboard. In a text field the person wants the text.
 */
export function imageFromClipboard(data: ClipboardLike | null, inTextField: boolean): File | null {
  if (!data) return null;
  if (inTextField && data.getData("text/plain").trim() !== "") return null;
  return Array.from(data.files).find((f) => f.type.startsWith("image/")) ?? null;
}
