"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import type { WishlistItem } from "@/lib/db";
import { sanitizeExternalUrl, wishlistDaysWaiting } from "@/lib/domain";
import { formatMoney } from "@/lib/format";
import { CategoryTag, ItemPhoto } from "@/components/ui";
import { listPhotoSrc } from "@/lib/photo-names";
import { DEFAULT_COOLDOWN_DAYS } from "./wishlist-list";
import { isRepeatClick } from "@/components/table/isRepeatClick";
import { IconCheck, IconExternalLink, IconPencil } from "@/components/icons";

/**
 * The phone layout of the wishlist: a stacked card list instead of the
 * table. Same rows, same actions — only the presentation differs, so both
 * views call the same handlers.
 */

/** The hostname of a store link, for the compact link chip. */
export function getDomain(urlStr: string): string {
  try {
    const u = new URL(urlStr.startsWith("http") ? urlStr : `https://${urlStr}`);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "Store";
  }
}

export default function WishlistMobileList({
  items,
  selectedIds,
  onToggleOne,
  onSkip,
  onConvert,
  onEdit,
}: {
  items: WishlistItem[];
  selectedIds: Set<number>;
  onToggleOne: (id: number) => void;
  onSkip: (item: WishlistItem) => void;
  onConvert: (item: WishlistItem) => void;
  onEdit: (item: WishlistItem) => void;
}) {
  const tz = useTimezone();
  return (
    <ul className="sm:hidden divide-y divide-line-soft">
      {items.map((item) => {
        const daysWaiting = wishlistDaysWaiting(item, tz);
        const cooldown = item.cooldownDays ?? DEFAULT_COOLDOWN_DAYS;
        const remaining = Math.max(0, cooldown - daysWaiting);
        const href = sanitizeExternalUrl(item.url);

        return (
          <li key={item.id} className="flex items-start gap-3 px-4 py-3">
            <input
              type="checkbox"
              aria-label={`Select ${item.name}`}
              checked={selectedIds.has(item.id)}
              onChange={() => onToggleOne(item.id)}
              className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-line text-brand focus:ring-accent"
            />

            <div className="flex min-w-0 flex-1 cursor-pointer gap-3" onClick={() => onEdit(item)}>
              <span className="h-9 w-9 shrink-0 overflow-hidden rounded-md border border-line-soft bg-wash [&_.photo-empty]:h-full [&_.photo-empty]:w-full [&_svg]:h-4 [&_svg]:w-4">
                <ItemPhoto src={listPhotoSrc(item.photoPath)} alt="" size={36} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit(item);
                    }}
                    className="text-left font-medium text-ink transition-colors hover:text-accent"
                    title="Click to edit item"
                  >
                    {item.name}
                  </button>
                  {item.url &&
                    (href ? (
                      <a
                        href={href}
                        onClick={(e) => e.stopPropagation()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent"
                        title={`Visit ${item.url}`}
                      >
                        <IconExternalLink width={11} height={11} />
                        <span className="max-w-[120px] truncate">{getDomain(item.url)}</span>
                      </a>
                    ) : (
                      <span className="max-w-[140px] truncate text-[11px] text-muted" title={item.url}>
                        {item.url}
                      </span>
                    ))}
                </div>

                {item.notes && (
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-muted" title={item.notes}>
                    {item.notes}
                  </p>
                )}

                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <span className="tabular text-[13px] font-medium text-ink">
                    {item.price !== null ? formatMoney(item.price) : <span className="text-muted">—</span>}
                  </span>
                  <CategoryTag category={item.category} subcategory={item.subcategory} showSubcategory />
                  {remaining === 0 ? (
                    <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent">
                      Cooldown done
                    </span>
                  ) : (
                    <span className="rounded bg-wash px-1.5 py-0.5 text-[11px] text-muted">
                      {remaining}d left
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-col gap-1">
              <button
                type="button"
                onClick={(e) => { if (!isRepeatClick(e)) onSkip(item); }}
                className="btn-secondary px-2 py-1 text-[11px] text-danger"
                title="Skip — counts as money not spent"
              >
                Skip
              </button>
              <button
                type="button"
                onClick={() => onConvert(item)}
                className="btn-secondary px-2 py-1 text-[11px] text-accent"
                title="I bought this: move to owned inventory"
              >
                <span className="inline-flex items-center justify-center gap-1">
                  <IconCheck width={11} height={11} />
                  Bought
                </span>
              </button>
              <button
                type="button"
                onClick={() => onEdit(item)}
                className="btn-secondary px-2 py-1 text-[11px]"
                title="Edit item"
              >
                <span className="inline-flex items-center justify-center gap-1">
                  <IconPencil width={11} height={11} />
                  Edit
                </span>
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
