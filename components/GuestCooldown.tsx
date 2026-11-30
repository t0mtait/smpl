"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  GUEST_WISHLIST_KEY,
  MAX_GUEST_ITEMS,
  parseGuestItems,
  type GuestWishItem,
} from "@/lib/guest-wishlist";

const DAY_MS = 86_400_000;

function Ring({ pct }: { pct: number }) {
  const r = 14;
  const c = 2 * Math.PI * r;
  const ready = pct >= 100;
  return (
    <span className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center">
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="18" cy="18" r={r} fill="none" strokeWidth="3.5" className="stroke-line" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${(Math.min(pct, 100) / 100) * c} ${c}`}
          className={ready ? "stroke-accent" : "stroke-accent/70"}
        />
      </svg>
      <span className={`tabular relative text-[10px] font-semibold ${ready ? "text-accent" : "text-ink"}`}>
        {Math.round(Math.min(pct, 100))}%
      </span>
    </span>
  );
}

/**
 * Try-before-signup impulse cooldown. Items live in localStorage and are
 * imported into the account on first sign-in (see GuestWishlistSync).
 */
export default function GuestCooldown() {
  const [items, setItems] = useState<GuestWishItem[]>([]);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [days, setDays] = useState("30");
  const [skipped, setSkipped] = useState(0);
  // Re-render each minute so the percentage ticks forward.
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    try {
      setItems(parseGuestItems(localStorage.getItem(GUEST_WISHLIST_KEY)));
    } catch {
      /* storage blocked: the demo still works for this visit */
    }
    setReady(true);
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const persist = (next: GuestWishItem[]) => {
    setItems(next);
    try {
      localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n || items.length >= MAX_GUEST_ITEMS) return;
    const p = price.trim() === "" ? null : Number(price);
    const d = Math.min(3650, Math.max(1, Math.round(Number(days) || 30)));
    persist([
      { name: n.slice(0, 120), price: p !== null && Number.isFinite(p) && p >= 0 ? p : null, cooldownDays: d, addedAt: new Date().toISOString() },
      ...items,
    ]);
    setName("");
    setPrice("");
  };

  const skip = (i: number) => {
    const it = items[i];
    setSkipped((s) => s + (it.price ?? 0));
    persist(items.filter((_, idx) => idx !== i));
  };

  return (
    <div className="card overflow-hidden shadow-lg">
      <div className="border-b border-line bg-shell/80 px-5 py-3">
        <p className="eyebrow text-[10px]">Try it now · no signup</p>
        <h2 className="display mt-0.5 text-xl sm:text-2xl">What are you tempted to buy?</h2>
      </div>

      <form onSubmit={add} className="space-y-3 p-5">
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Noise-cancelling headphones"
          aria-label="Item you want to buy"
          maxLength={120}
        />
        <div className="flex flex-wrap items-end gap-3">
          <label className="block w-28">
            <span className="label">Price</span>
            <input
              className="input tabular"
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="0"
            />
          </label>
          <label className="block w-28">
            <span className="label">Wait (days)</span>
            <input
              className="input tabular"
              type="number"
              min="1"
              max="3650"
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          </label>
          <button type="submit" className="btn-primary" disabled={!name.trim() || items.length >= MAX_GUEST_ITEMS}>
            Start cooldown
          </button>
        </div>
      </form>

      <div className="min-h-[96px] border-t border-line px-5 py-3">
        {ready && items.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-muted">
            Add something you want. If you still want it when the timer ends, it&apos;s a considered purchase.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {items.map((it, i) => {
              const elapsed = (now - new Date(it.addedAt).getTime()) / DAY_MS;
              const pct = Math.max(0, (elapsed / it.cooldownDays) * 100);
              const left = Math.max(0, Math.ceil(it.cooldownDays - elapsed));
              return (
                <li key={`${it.addedAt}-${i}`} className="flex items-center gap-3 py-2.5">
                  <Ring pct={pct} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium text-ink">{it.name}</p>
                    <p className="text-[12px] text-muted">
                      {it.price !== null ? `$${it.price.toLocaleString()} · ` : ""}
                      {pct >= 100 ? "Cooldown passed. Still want it?" : `${left} ${left === 1 ? "day" : "days"} to go`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => skip(i)}
                    className="shrink-0 text-[12px] font-medium text-muted underline-offset-2 hover:text-ink hover:underline"
                  >
                    Skip it
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-line bg-wash/60 px-5 py-3 text-[13px]">
        {skipped > 0 && (
          <p className="mb-2 font-medium text-accent">
            💸 You just kept <span className="tabular font-bold">${skipped.toLocaleString()}</span> in your pocket.
          </p>
        )}
        {items.length > 0 ? (
          <Link href="/auth/register" className="font-semibold text-accent hover:underline">
            Save my list with a free account →
          </Link>
        ) : (
          <span className="text-muted">Free to use. Your list saves to your account when you sign up.</span>
        )}
      </div>
    </div>
  );
}
