"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ImportModal } from "@/components/ImportModal";
import { IconExport } from "@/components/icons";

/** Adding many things at once, offered where one thing is added. */
export function ImportButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const showInventory = () => {
    // Refresh first, so the next page is not an old copy.
    router.refresh();
    router.push("/items");
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn-secondary" title="Import from CSV, Excel, or Notion">
        <IconExport width={16} height={16} className="rotate-180" />
        Import
      </button>
      <ImportModal isOpen={open} onClose={() => setOpen(false)} onSuccess={showInventory} />
    </>
  );
}
