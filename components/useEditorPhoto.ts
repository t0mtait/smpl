"use client";

import type { RefObject } from "react";
import { sendJson, uploadPhoto, type PhotoResult } from "@/lib/save-client";
import { useBusyIds } from "@/components/useBusyIds";

interface PhotoRow {
  id: number;
  name: string;
  photoPath: string | null;
}

/**
 * Photo changes in an editor. They are saved at once, and the editor may show
 * another row, or none, by the time one is done.
 */
export function useEditorPhoto<T extends PhotoRow>({
  path,
  openId,
  fieldsFor,
  merge,
  report,
  onPhoto,
  onError,
}: {
  path: "/api/items" | "/api/wishlist";
  /** The row the editor shows now, or null. */
  openId: RefObject<number | null>;
  /** The row the editor's fields belong to. They outlive closing. */
  fieldsFor: RefObject<number | null>;
  merge: (row: T) => void;
  report: (message: string) => void;
  /** Show the saved row's photo in the editor. */
  onPhoto: (row: T) => void;
  onError: (message: string | null) => void;
}): {
  isBusy: (id: number | null) => boolean;
  upload: (row: T, file: File) => Promise<void>;
  remove: (row: T) => Promise<void>;
} {
  const { isBusy, whileBusy } = useBusyIds();

  const change = async (row: T, send: () => Promise<PhotoResult<T>>) => {
    onError(null);
    const result = await whileBusy(row.id, send);
    if ("error" in result) {
      if (openId.current === row.id) onError(result.error);
      else report(`“${row.name}”: ${result.error}`);
      return;
    }
    merge(result.item);
    // Not openId: a failed save reopens the editor with these fields.
    if (fieldsFor.current === row.id) onPhoto(result.item);
  };

  return {
    isBusy,
    upload: (row, file) => change(row, () => uploadPhoto<T>(`${path}/${row.id}/photo`, file)),
    remove: (row) =>
      change(row, async () => {
        const result = await sendJson("PATCH", `${path}/${row.id}`, { photoPath: null }, "Could not remove the photo.");
        if (!result.ok) return { error: result.error };
        const item = result.data.item as T | undefined;
        return item ? { item } : { error: "Could not remove the photo." };
      }),
  };
}
