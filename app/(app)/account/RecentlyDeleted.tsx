"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ItemName } from "@/components/ui";
import { IconChevronDown } from "@/components/icons";

export interface DeletedEntry {
  id: number;
  name: string;
  /** YYYY-MM-DD in the account's timezone. */
  deletedOn: string;
}

export default function RecentlyDeleted({ items }: { items: DeletedEntry[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (items.length === 0) return null;

  const restore = async (id: number) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch("/api/items/deleted", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemIds: [id] }),
      });
      if (!res.ok) setError("Could not restore this item.");
      router.refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="mt-4" aria-labelledby="recently-deleted">
      <h3 className="text-sm font-medium text-ink">
        <button
          type="button"
          id="recently-deleted"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="inline-flex min-h-[44px] items-center gap-1.5 sm:min-h-0"
        >
          <IconChevronDown
            aria-hidden="true"
            width={14}
            height={14}
            className={`transition-transform ${open ? "rotate-180" : ""}`}
          />
          Recently deleted ({items.length})
        </button>
      </h3>
      {open && error && <p className="mt-1 text-xs text-danger">{error}</p>}
      {open && (
        <ul className="mt-2 max-h-64 divide-y divide-line-soft overflow-y-auto rounded-lg border border-line">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm text-ink"><ItemName name={item.name} /></div>
                <p className="text-xs text-muted">Deleted {item.deletedOn}</p>
              </div>
              <button
                type="button"
                onClick={() => void restore(item.id)}
                disabled={busyId !== null}
                className="btn-secondary shrink-0 px-3 py-1 text-xs"
              >
                {busyId === item.id ? "Restoring…" : "Restore"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
