"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { DELETE_CONFIRMATION } from "@/lib/account-privacy";
import { IconExport, IconTrash } from "@/components/icons";

interface PrivacySectionProps {
  isPro: boolean;
}

export default function PrivacySection({ isPro }: PrivacySectionProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmed = typed.trim().toLowerCase() === DELETE_CONFIRMATION;

  const close = () => {
    if (busy) return;
    setOpen(false);
    setTyped("");
    setError(null);
  };

  const removeAccount = async () => {
    if (!confirmed) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/user/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: typed.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not delete the account.");
        setBusy(false);
        return;
      }
      router.replace("/auth/login");
      router.refresh();
    } catch {
      setError("Network error. Try again.");
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 border-t border-line-soft pt-4">
      <h2 className="display text-lg text-ink">Your data</h2>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Download a JSON file of your items, wishlist, money not spent, categories, and disposals.
        Photos are linked in that file and stay available while this account exists.
        {isPro ? " Spreadsheet and zip export stays here too." : " Spreadsheet export is on Pro."}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a
          href="/api/export?type=json"
          download
          className="btn-secondary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
        >
          <IconExport width={13} height={13} />
          <span>Download my data</span>
        </a>
        {isPro ? (
          <a
            href="/api/export"
            download
            className="btn-secondary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <IconExport width={13} height={13} />
            <span>Export spreadsheets</span>
          </a>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn-secondary px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 text-danger hover:bg-danger-soft hover:border-danger-line"
        >
          <IconTrash width={13} height={13} />
          <span>Delete my account</span>
        </button>
      </div>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <div className="card w-full max-w-md space-y-3 p-5">
            <h3 id="delete-account-title" className="display text-xl text-ink">
              Delete your account?
            </h3>
            <p className="text-sm leading-relaxed text-muted">
              This removes your items, wishlist, money not spent, categories, photos, and sign-in.
              It cannot be undone.
            </p>
            <p className="text-sm text-ink">
              Type <span className="font-medium">{DELETE_CONFIRMATION}</span> to confirm.
            </p>
            <input
              className="input text-sm"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              aria-label="Type delete my account to confirm"
            />
            {error ? (
              <p className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary px-3.5 py-1.5 text-xs" onClick={close} disabled={busy}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger px-3.5 py-1.5 text-xs disabled:opacity-50"
                disabled={!confirmed || busy}
                onClick={() => void removeAccount()}
              >
                {busy ? "Deleting…" : "Delete my account"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
