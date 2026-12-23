"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconExport } from "@/components/icons";
import { MAX_RESTORE_BYTES, parseBackup } from "@/lib/restore";
import type { RestoreCounts } from "@/lib/db/restore";

const LABELS: [keyof RestoreCounts, string][] = [
  ["items", "items"],
  ["disposals", "disposals"],
  ["wishlist", "wishlist items"],
  ["decisions", "decisions"],
  ["categories", "categories"],
];

/** "Restore from JSON": show what a file holds, then add it to the account. */
export default function RestoreBackup() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ text: string; summary: string } | null>(null);
  const [counts, setCounts] = useState<RestoreCounts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = async (chosen: File) => {
    setFile(null);
    setCounts(null);
    setError(null);
    if (chosen.size > MAX_RESTORE_BYTES) return setError("The file is larger than 10 MB.");
    try {
      const text = await chosen.text();
      const parsed = parseBackup(JSON.parse(text));
      if (!parsed.ok) return setError(parsed.error);
      const { items, wishlist, decisions } = parsed.data;
      setFile({
        text,
        summary: `${items.length} items, ${wishlist.length} wishlist items, ${decisions.length} decisions.`,
      });
    } catch {
      setError("The file is not valid JSON.");
    }
  };

  const restore = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/import/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: file.text,
      });
      const data = (await res.json().catch(() => ({}))) as { counts?: RestoreCounts; error?: string };
      if (!res.ok || !data.counts) return setError(data.error || "Restore failed.");
      setCounts(data.counts);
      setFile(null);
      router.refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="btn-secondary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
      >
        <IconExport width={13} height={13} className="rotate-180" />
        <span>Restore from JSON</span>
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        className="hidden"
        aria-label="JSON export to restore"
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = "";
          if (chosen) void choose(chosen);
        }}
      />
      {(file || counts || error) && (
        <div role="status" className="w-full rounded-lg border border-line bg-wash px-3 py-2 text-xs text-ink">
          {error && <p className="text-danger">{error}</p>}
          {file && (
            <>
              <p>{file.summary}</p>
              <p className="mt-1 text-muted">This adds to your account. Nothing is replaced. Photos are not included.</p>
              <button type="button" onClick={() => void restore()} disabled={busy} className="btn-primary mt-2 px-3.5 py-1.5 text-xs">
                {busy ? "Restoring…" : "Restore"}
              </button>
            </>
          )}
          {counts && (
            <ul>
              {LABELS.map(([key, label]) => (
                <li key={key}>
                  {counts[key].added} {label} added, {counts[key].skipped} skipped
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
