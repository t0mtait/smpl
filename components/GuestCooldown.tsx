"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  GUEST_AVOIDED_KEY,
  GUEST_WISHLIST_KEY,
  MAX_GUEST_ITEMS,
  parseGuestAvoided,
  parseGuestItems,
  type GuestAvoidedItem,
  type GuestWishItem,
} from "@/lib/guest-wishlist";

const DAY_MS = 86_400_000;

const QUICK_EXAMPLES: { name: string; price: number }[] = [
  { name: "Noise-cancelling headphones", price: 250 },
  { name: "Espresso machine", price: 180 },
  { name: "Mechanical keyboard", price: 140 },
];

function pingAnalytics(event: string, meta?: Record<string, unknown>) {
  try {
    const body = JSON.stringify({ event, meta });
    if (typeof navigator !== "undefined" && navigator.sendBeacon) {
      navigator.sendBeacon("/api/analytics", new Blob([body], { type: "application/json" }));
      return;
    }
    fetch("/api/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* ignore */
  }
}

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
  const [avoided, setAvoided] = useState<GuestAvoidedItem[]>([]);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [days, setDays] = useState("30");
  // Re-render each minute so the percentage ticks forward.
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    try {
      setItems(parseGuestItems(localStorage.getItem(GUEST_WISHLIST_KEY)));
      setAvoided(parseGuestAvoided(localStorage.getItem(GUEST_AVOIDED_KEY)));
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

  const persistAvoided = (next: GuestAvoidedItem[]) => {
    setAvoided(next);
    try {
      localStorage.setItem(GUEST_AVOIDED_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const addItem = (itemName: string, itemPrice: number | null, cooldownDays: number) => {
    const n = itemName.trim();
    if (!n || items.length >= MAX_GUEST_ITEMS) return;
    persist([
      {
        name: n.slice(0, 120),
        price: itemPrice !== null && Number.isFinite(itemPrice) && itemPrice >= 0 ? itemPrice : null,
        cooldownDays: Math.min(3650, Math.max(1, Math.round(cooldownDays || 30))),
        addedAt: new Date().toISOString(),
      },
      ...items,
    ]);
    pingAnalytics("guest_cooldown_add", { hasPrice: itemPrice !== null, cooldownDays });
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const p = price.trim() === "" ? null : Number(price);
    const d = Math.min(3650, Math.max(1, Math.round(Number(days) || 30)));
    addItem(name, p, d);
    setName("");
    setPrice("");
  };

  const skip = (i: number) => {
    const it = items[i];
    persistAvoided([{ name: it.name, price: it.price }, ...avoided].slice(0, MAX_GUEST_ITEMS));
    persist(items.filter((_, idx) => idx !== i));
    pingAnalytics("guest_cooldown_skip", { price: it.price });
  };

  const skipped = avoided.reduce((sum, a) => sum + (a.price ?? 0), 0);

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
          <label className="block min-w-[100px] flex-1 sm:flex-none sm:w-28">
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
          <label className="block min-w-[100px] flex-1 sm:flex-none sm:w-28">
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
          <button
            type="submit"
            className="btn-primary w-full sm:w-auto"
            disabled={!name.trim() || items.length >= MAX_GUEST_ITEMS}
          >
            Start cooldown
          </button>
        </div>
      </form>

      <div className="min-h-[96px] border-t border-line px-5 py-3">
        {ready && items.length === 0 ? (
          <div className="py-2 text-center">
            <p className="text-[13px] text-muted">
              Add something you want, or try one in 1 tap:
            </p>
            <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
              {QUICK_EXAMPLES.map((ex) => (
                <button
                  key={ex.name}
                  type="button"
                  onClick={() => addItem(ex.name, ex.price, Number(days) || 30)}
                  className="rounded-full border border-line bg-wash px-3 py-1 text-[12px] font-medium text-ink-soft transition-colors hover:border-accent hover:text-accent"
                >
                  + {ex.name} (${ex.price})
                </button>
              ))}
            </div>
          </div>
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
        {items.length > 0 || skipped > 0 ? (
          <Link href="/auth/register" className="font-semibold text-accent hover:underline">
            {items.length > 0
              ? "Save my cooldown list with a free account →"
              : `Save my $${skipped.toLocaleString()} not spent with a free account →`}
          </Link>
        ) : (
          <span className="text-muted">Free to use. Your list saves to your account when you sign up.</span>
        )}
      </div>
    </div>
  );
}
