"use client";

import { useEffect, useRef, useState } from "react";
import { fitTextFontSize, formatShareMoney } from "@/lib/share-types";
import { IconCheck, IconCopy, IconExport, IconSparkles, IconX } from "./icons";

/** Canvas font stacks, resolved from the loaded next/font CSS variables. */
let canvasFonts = { sans: "Lora, Georgia, serif", display: "Lora, Georgia, serif" };

function resolveCanvasFonts() {
  if (typeof document === "undefined") return;
  const cs = getComputedStyle(document.documentElement);
  const sans = cs.getPropertyValue("--font-sans").trim();
  const display = cs.getPropertyValue("--font-display").trim();
  canvasFonts = {
    sans: sans ? `${sans}, Georgia, serif` : "Lora, Georgia, serif",
    display: display ? `${display}, Georgia, serif` : "Lora, Georgia, serif",
  };
}

export interface ShareWinStats {
  totalOffloaded: number;
  totalRecovered: number;
  soldCount: number;
  donatedCount: number;
  ownedCount?: number;
  disposedCount?: number;
  userName?: string;
  /** The owner's currency, so the exported PNG never guesses a symbol. */
  currency?: string;
}

interface ShareWinModalProps {
  isOpen: boolean;
  onClose: () => void;
  stats: ShareWinStats;
}

export function ShareWinContent({
  stats,
  active = true,
}: {
  stats: ShareWinStats;
  active?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copiedImage, setCopiedImage] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const createLink = async (regenerate: boolean) => {
    setLinkBusy(true);
    setLinkError(null);
    try {
      const res = await fetch("/api/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setLinkError(data.error ?? "Could not create a link.");
        return;
      }
      setShareUrl(data.url);
      try {
        await navigator.clipboard.writeText(data.url);
        setLinkCopied(true);
        setTimeout(() => setLinkCopied(false), 2500);
      } catch {
        /* clipboard unavailable: the URL is shown below */
      }
    } catch {
      setLinkError("Network error.");
    } finally {
      setLinkBusy(false);
    }
  };

  const formattedRecovered = formatShareMoney(stats.totalRecovered, stats.currency ?? "USD");
  const ownedCount = stats.ownedCount ?? 0;

  // Render high-res social image (1200x630) to canvas
  useEffect(() => {
    if (!active || !canvasRef.current) return;
    const canvas = canvasRef.current;
    let cancelled = false;

    const draw = () => {
    if (cancelled) return;
    resolveCanvasFonts();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Dimensions
    const w = 1200;
    const h = 630;
    canvas.width = w;
    canvas.height = h;

    // Background: Warm Paper palette
    ctx.fillStyle = "#FBF9F5"; // warm paper
    ctx.fillRect(0, 0, w, h);

    // Subtle inner border
    ctx.strokeStyle = "#E7E2D6"; // paper line
    ctx.lineWidth = 12;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    // Header Tag / Pill
    ctx.fillStyle = "#EFECE4";
    roundRect(ctx, 80, 70, 240, 44, 22);
    ctx.fill();

    ctx.fillStyle = "#5E5A54";
    ctx.font = `600 16px ${canvasFonts.sans}`;
    ctx.letterSpacing = "2px";
    ctx.fillText("DECLUTTER REPORT", 108, 98);

    // App Branding Right
    ctx.fillStyle = "#1E1D1A";
    ctx.font = `600 36px ${canvasFonts.display}`;
    ctx.letterSpacing = "0px";
    ctx.fillText("smpl.", w - 180, 102);

    // Hero Title
    ctx.fillStyle = "#1E1D1A";
    ctx.font = `500 68px ${canvasFonts.display}`;
    ctx.fillText("Possessions offloaded.", 80, 200);

    // Subtitle / Motto
    ctx.fillStyle = "#736E65";
    ctx.font = `400 24px ${canvasFonts.sans}`;
    ctx.fillText("Know what you own. Let go of what you don't.", 80, 245);

    // Stat Cards (4 across: 80 + 4*242 + 3*24 = 1120)
    const cardY = 300;
    const cardH = 190;
    const cardW = 242;
    const gap = 24;

    drawStatCard(ctx, 80, cardY, cardW, cardH, "ITEMS OWNED", `${ownedCount}`, "total items owned", "#1E1D1A");
    drawStatCard(ctx, 80 + cardW + gap, cardY, cardW, cardH, "ITEMS FREED", `${stats.totalOffloaded}`, "items cleared out", "#1E1D1A");
    drawStatCard(ctx, 80 + (cardW + gap) * 2, cardY, cardW, cardH, "CASH RECOVERED", formattedRecovered, "from intentional sales", "#226B48");
    drawStatCard(ctx, 80 + (cardW + gap) * 3, cardY, cardW, cardH, "PASSED FORWARD", `${stats.donatedCount}`, "donated to others", "#8F5E24");

    // Footer Bar
    ctx.fillStyle = "#E7E2D6";
    ctx.fillRect(80, 530, w - 160, 2);

    ctx.fillStyle = "#8F897F";
    ctx.font = `500 18px ${canvasFonts.sans}`;
    ctx.fillText("Tracked with smpl. — A calm, mindful inventory companion", 80, 565);

    ctx.fillStyle = "#1E1D1A";
    ctx.font = `600 18px ${canvasFonts.sans}`;
    ctx.fillText("gosmpl.app", w - 210, 565);
    };

    // Wait for the brand fonts so the exported PNG never falls back to system type.
    const fontsReady = typeof document !== "undefined" ? document.fonts?.ready : undefined;
    if (fontsReady) {
      fontsReady.then(draw, draw);
    } else {
      draw();
    }
    return () => {
      cancelled = true;
    };
  }, [active, stats, formattedRecovered, ownedCount]);

  const shareText = `Just reviewed my declutter progress with smpl. (https://gosmpl.app):\n` +
    `🏠 ${ownedCount} total items owned\n` +
    `📦 ${stats.totalOffloaded} items cleared out\n` +
    `💰 ${formattedRecovered} recovered in sales\n` +
    `🌱 ${stats.donatedCount} items donated to new homes\n` +
    `Less clutter, clearer numbers.`;

  const handleCopyImage = async () => {
    if (!canvasRef.current) return;
    try {
      canvasRef.current.toBlob(async (blob) => {
        if (!blob) return;
        if (navigator.clipboard && window.ClipboardItem) {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": blob }),
          ]);
          setCopiedImage(true);
          setTimeout(() => setCopiedImage(false), 2500);
        } else {
          handleDownloadImage();
        }
      }, "image/png");
    } catch {
      handleDownloadImage();
    }
  };

  const handleDownloadImage = () => {
    if (!canvasRef.current) return;
    const url = canvasRef.current.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `smpl-declutter-win.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleCopyText = async () => {
    await navigator.clipboard.writeText(shareText);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2500);
  };

  return (
    <div className="space-y-5">
      {/* Visual Card Preview */}
      <div className="relative rounded-xl border border-line-soft bg-paper p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-wider text-muted uppercase bg-wash px-2.5 py-1 rounded-full">
            Declutter Report
          </span>
          <span className="display text-lg text-ink">smpl.</span>
        </div>

        <div>
          <h3 className="display text-2xl sm:text-3xl text-ink">
            Possessions offloaded.
          </h3>
          <p className="text-xs text-muted mt-0.5">Know what you own. Let go of what you don&apos;t.</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
          <div className="min-w-0 rounded-lg bg-wash/60 p-3 text-center border border-line-soft/60">
            <span className="text-[10px] uppercase font-semibold text-muted block">Owned</span>
            <span className="text-xl sm:text-2xl font-bold text-ink block mt-0.5 truncate tabular">
              {ownedCount}
            </span>
            <span className="text-[10px] text-muted">total items owned</span>
          </div>
          <div className="min-w-0 rounded-lg bg-wash/60 p-3 text-center border border-line-soft/60">
            <span className="text-[10px] uppercase font-semibold text-muted block">Freed</span>
            <span className="text-xl sm:text-2xl font-bold text-ink block mt-0.5 truncate tabular">
              {stats.totalOffloaded}
            </span>
            <span className="text-[10px] text-muted">items</span>
          </div>
          <div className="min-w-0 rounded-lg bg-accent-soft p-3 text-center border border-accent/25">
            <span className="text-[10px] uppercase font-semibold text-accent block">Recovered</span>
            <span className="text-xl sm:text-2xl font-bold text-accent block mt-0.5 truncate tabular">
              {formattedRecovered}
            </span>
            <span className="text-[10px] text-accent/80">in cash</span>
          </div>
          <div className="min-w-0 rounded-lg bg-warn-soft p-3 text-center border border-warn/25">
            <span className="text-[10px] uppercase font-semibold text-warn block">Donated</span>
            <span className="text-xl sm:text-2xl font-bold text-warn block mt-0.5 truncate tabular">
              {stats.donatedCount}
            </span>
            <span className="text-[10px] text-warn/80">to others</span>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-between text-[11px] text-muted border-t border-line-soft/60">
          <span>gosmpl.app</span>
          <span>Mindful inventory &amp; decluttering</span>
        </div>
      </div>

      {/* Public link: aggregates only, no item names or prices */}
      <div className="rounded-xl border border-line-soft bg-wash/40 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium text-ink">Public link</p>
            <p className="text-xs text-muted">Totals only. Regenerate any time to turn old links off.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => createLink(false)}
              disabled={linkBusy}
              className="btn-secondary text-xs flex items-center gap-1.5"
            >
              {linkCopied ? <IconCheck width={14} height={14} className="text-accent" /> : <IconCopy width={14} height={14} />}
              {linkCopied ? "Link copied!" : shareUrl ? "Copy link" : "Create & copy public link"}
            </button>
            {shareUrl ? (
              <button
                type="button"
                onClick={() => createLink(true)}
                disabled={linkBusy}
                className="btn-secondary text-xs"
                title="Create a new link and disable the old one"
              >
                Regenerate link
              </button>
            ) : null}
          </div>
        </div>
        {shareUrl ? (
          <input readOnly value={shareUrl} className="input text-xs" onFocus={(e) => e.currentTarget.select()} />
        ) : null}
        {linkError ? <p className="text-xs text-danger">{linkError}</p> : null}
      </div>

      {/* Hidden Canvas used for high-res PNG generation */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2">
        <button
          type="button"
          onClick={handleCopyText}
          className="btn-secondary text-xs sm:text-sm flex items-center justify-center gap-1.5"
        >
          {copiedText ? <IconCheck width={15} height={15} className="text-accent" /> : <IconCopy width={15} height={15} />}
          {copiedText ? "Copied text snippet!" : "Copy text snippet"}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadImage}
            className="btn-secondary text-xs sm:text-sm flex-1 sm:flex-initial flex items-center justify-center gap-1.5"
            title="Download image"
          >
            <IconExport width={15} height={15} />
            Save PNG
          </button>
          <button
            type="button"
            onClick={handleCopyImage}
            className="btn-primary text-xs sm:text-sm flex-1 sm:flex-initial flex items-center justify-center gap-1.5"
          >
            {copiedImage ? <IconCheck width={15} height={15} /> : <IconSparkles width={15} height={15} />}
            {copiedImage ? "Image copied!" : "Copy graphic"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ShareWinModal({ isOpen, onClose, stats }: ShareWinModalProps) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="card relative w-full max-w-xl bg-paper border border-line shadow-2xl p-6 sm:p-7 flex flex-col space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-line-soft">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-wash text-accent">
                <IconSparkles width={15} height={15} />
              </span>
              <p className="eyebrow">Milestone</p>
            </div>
            <h2 id="share-title" className="display text-2xl sm:text-3xl mt-1 text-ink">
              Share your declutter win
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-wash hover:text-ink transition-colors"
            title="Close"
          >
            <IconX width={20} height={20} />
          </button>
        </div>

        <ShareWinContent stats={stats} active={isOpen} />
      </div>
    </div>
  );
}

function drawStatCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  tag: string,
  val: string,
  caption: string,
  valColor: string
) {
  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();

  ctx.strokeStyle = "#E7E2D6";
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 16);
  ctx.stroke();

  const maxW = w - 48;

  ctx.fillStyle = "#736E65";
  ctx.font = `600 14px ${canvasFonts.sans}`;
  ctx.letterSpacing = "1px";
  ctx.fillText(tag, x + 24, y + 42, maxW);

  const valPx = fitTextFontSize(
    (px) => {
      ctx.font = `bold ${px}px ${canvasFonts.sans}`;
      return ctx.measureText(val).width;
    },
    maxW,
    44,
    20
  );
  ctx.fillStyle = valColor;
  ctx.font = `bold ${valPx}px ${canvasFonts.sans}`;
  ctx.letterSpacing = "-0.5px";
  ctx.fillText(val, x + 24, y + 104, maxW);

  ctx.fillStyle = "#8F897F";
  ctx.font = `400 16px ${canvasFonts.sans}`;
  ctx.letterSpacing = "0px";
  ctx.fillText(caption, x + 24, y + 145, maxW);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
