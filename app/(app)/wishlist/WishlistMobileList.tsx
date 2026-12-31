"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import type { WishlistItem } from "@/lib/db";
import { wishlistDaysWaiting } from "@/lib/domain";
import { formatMoney } from "@/lib/format";
import { CategoryTag } from "@/components/ui";
import { PhoneRow, RowButton, RowMoney } from "@/components/phone";
import { DEFAULT_COOLDOWN_DAYS } from "./wishlist-list";

/** The hostname of a store link, for the compact link chip. */
export function getDomain(urlStr: string): string {
  try {
    const u = new URL(urlStr.startsWith("http") ? urlStr : `https://${urlStr}`);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "Store";
  }
}

/** How far the wait is, filled in and marked when it is done. */
function WaitRing({ percent, done }: { percent: number; done: boolean }) {
  const r = 20.5;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex h-11 w-11 items-center justify-center">
      <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="22" cy="22" r={r} fill="none" strokeWidth="3" className="stroke-line" />
        {percent > 0 ? (
          <circle
            cx="22"
            cy="22"
            r={r}
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={`${(percent / 100) * c} ${c}`}
            className="stroke-accent"
          />
        ) : null}
      </svg>
      <span className={`tabular relative text-[11px] font-semibold ${done ? "text-accent" : "text-ink"}`}>
        {percent}%
      </span>
    </span>
  );
}

/** The wishlist on phones: the iPhone app's rows. The store link is in the row's editor. */
export default function WishlistMobileList({
  items,
  selectedIds,
  onToggleOne,
  onRemove,
  onConvert,
  onEdit,
}: {
  items: WishlistItem[];
  selectedIds: Set<number>;
  onToggleOne: (id: number) => void;
  onRemove: (item: WishlistItem) => void;
  onConvert: (item: WishlistItem) => void;
  onEdit: (item: WishlistItem) => void;
}) {
  const tz = useTimezone();
  return (
    <ul className="divide-y divide-line-soft sm:hidden">
      {items.map((item) => {
        const waiting = wishlistDaysWaiting(item, tz);
        const cooldown = Math.max(1, item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS);
        const remaining = Math.max(0, cooldown - waiting);
        const done = remaining === 0;

        return (
          <PhoneRow
            key={item.id}
            name={item.name}
            photoPath={item.photoPath}
            selected={selectedIds.has(item.id)}
            selecting={selectedIds.size > 0}
            onToggle={() => onToggleOne(item.id)}
            onOpen={() => onEdit(item)}
            aside={<WaitRing percent={Math.min(100, Math.round((waiting / cooldown) * 100))} done={done} />}
            actions={
              <>
                <RowButton tone="accent" onClick={() => onConvert(item)}>Add to inventory</RowButton>
                <RowButton tone="danger" onClick={() => onRemove(item)}>Remove</RowButton>
              </>
            }
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <RowMoney unknown={item.price === null}>{item.price === null ? "—" : formatMoney(item.price)}</RowMoney>
              <CategoryTag category={item.category} subcategory={item.subcategory} />
            </div>
            <p className={`text-xs ${done ? "text-accent" : "text-muted"}`}>
              {done ? "Cooldown done · ready to decide" : `${remaining}d left · ${waiting}d waiting`}
            </p>
            {item.notes ? <p className="line-clamp-2 break-words text-xs text-muted">{item.notes}</p> : null}
          </PhoneRow>
        );
      })}
    </ul>
  );
}
