"use client";

import { useState } from "react";
import { ShareSnapshot, formatShareMoney, formatShareNumber } from "@/lib/share-types";
import { renderShareImage } from "@/lib/share-image";

/**
 * The owner's own share panel: their numbers plus the tools to post them.
 *
 * The share link is fetched from /api/share, which mints the account's
 * random token on first use. Nothing is shown until the link exists, so
 * the page cannot display a URL that 404s.
 */
export function ShareCard({
  snapshot,
  displayName,
}: {
  snapshot: ShareSnapshot;
  displayName: string;
}) {
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [imageCopied, setImageCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function makeLink() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/share", { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { url: string };
      setLink(data.url);
    } catch {
      setError("Could not create a share link");
    } finally {
      setBusy(false);
    }
  }

  async function downloadImage() {
    setError(null);
    try {
      const blob = await renderShareImage(snapshot);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "smpl-declutter-report.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setError("Could not create the image");
    }
  }

  async function copyImage() {
    setError(null);
    try {
      const blob = await renderShareImage(snapshot);
      if (!navigator.clipboard || !window.ClipboardItem) {
        await downloadImage();
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setImageCopied(true);
      setTimeout(() => setImageCopied(false), 2000);
    } catch {
      setError("Could not copy the image. Try Download image instead.");
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy — select the link and copy it manually");
    }
  }

  async function nativeShare() {
    if (!link) return;
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({
          title: "smpl.",
          text: `I have let go of ${formatShareNumber(snapshot.itemsOffloaded)} of the ${formatShareNumber(snapshot.itemsTracked)} things I track, and got ${formatShareMoney(snapshot.lifetimeRecovered)} back.`,
          url: link,
        });
        return;
      } catch {
        // The user dismissed the share sheet — fall through to copying.
      }
    }
    copy();
  }

  return (
    <div className="card border-line bg-paper p-6 shadow-sm sm:p-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="display text-2xl text-ink">Your declutter report</h1>
          <p className="mt-1 text-sm text-muted">
            {displayName} — share these numbers, or keep them to yourself.
          </p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-muted">Tracked</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            {formatShareNumber(snapshot.itemsTracked)}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-widest text-muted">Offloaded</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-accent">
            {formatShareNumber(snapshot.itemsOffloaded)}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-widest text-muted">Recovered</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            {formatShareMoney(snapshot.lifetimeRecovered)}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-widest text-muted">In purgatory</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            {formatShareNumber(snapshot.inPurgatory)}
          </p>
        </div>
      </div>

      <div className="mt-8 border-t border-line-soft pt-6">
        <p className="text-sm text-muted">
          Your image and share card show only these totals — never item names, prices or
          photos.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={downloadImage} className="btn-primary">
            Download image
          </button>
          <button type="button" onClick={copyImage} className="btn-secondary">
            {imageCopied ? "Copied!" : "Copy image"}
          </button>
        </div>
        <p className="mt-2 text-xs text-muted">
          A PNG of these totals to post anywhere. No link needed.
        </p>

        <div className="mt-6 border-t border-line-soft pt-5" />
        {!link ? (
          <button
            type="button"
            onClick={makeLink}
            disabled={busy}
            className="btn-primary mt-4 w-full sm:w-auto disabled:opacity-60"
          >
            {busy ? "Creating…" : "Or create a share link"}
          </button>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex items-center gap-2 rounded-xl border border-line bg-wash/60 px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm text-ink">{link}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={nativeShare} className="btn-primary">
                Share
              </button>
              <button type="button" onClick={copy} className="btn-secondary">
                {copied ? "Copied!" : "Copy link"}
              </button>
            </div>
            <p className="text-xs text-muted">
              Anyone with this link can see these totals. Regenerate it any time
              by creating a new card.
            </p>
          </div>
        )}

        {error && <p className="mt-3 text-sm text-clay">{error}</p>}
      </div>
    </div>
  );
}
