import { formatCategory, getCategoryStyle, getSubcategoryStyle } from "@/lib/format";
import { listPhotoSrc } from "@/lib/photo-names";

/** The small photo in a table row: 28px, and 42px from a 1280px window up. */
export function RowPhoto({ photoPath }: { photoPath?: string | null }) {
  return (
    <span className="h-7 w-7 shrink-0 overflow-hidden rounded-md border border-line-soft bg-wash xl:h-[42px] xl:w-[42px] [&_.photo-empty]:h-full [&_.photo-empty]:w-full [&_svg]:h-4 [&_svg]:w-4 xl:[&_svg]:h-6 xl:[&_svg]:w-6">
      <ItemPhoto src={listPhotoSrc(photoPath)} alt="" size={42} />
    </span>
  );
}

/** Photo + name + location, used in table name cells. */
export function ItemNameContent({
  item,
}: {
  item: { name: string; location?: string | null; photoPath?: string | null };
}) {
  return (
    <span className="inline-flex max-w-full items-center gap-2 align-middle">
      <RowPhoto photoPath={item.photoPath} />
      <span className="min-w-0">
        <span className="block truncate" title={item.name}>{item.name}</span>
        {item.location ? (
          <span className="block truncate text-[11px] font-normal text-muted">{item.location}</span>
        ) : null}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------
   Priority ring — a circular bar for the 0-100 wishlist priority.
   ------------------------------------------------------------------ */

export function PriorityRing({
  priority,
  size = 36,
  stroke = 3.5,
  showLabel = false,
}: {
  priority: number;
  size?: number;
  stroke?: number;
  showLabel?: boolean;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const val = Math.max(0, Math.min(100, Math.round(priority)));
  const offset = c * (1 - val / 100);

  // Tone follows priority value:
  // 70-100: clay (warm/urgent priority)
  // 40-69: warn (amber/medium)
  // 0-39: ink-soft / muted
  const strokeClass =
    val >= 70 ? "stroke-clay" : val >= 40 ? "stroke-warn" : "stroke-ink-soft";

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center select-none"
      style={{ width: size, height: size }}
      title={`Priority: ${val}`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-line"
        />
        {val > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            className={strokeClass}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            style={{ transition: "stroke-dashoffset 400ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span
          className={`tabular font-semibold leading-none text-ink ${
            size >= 44
              ? "text-sm"
              : val === 100
              ? "text-[10px]"
              : "text-[11px]"
          }`}
        >
          {val}
        </span>
        {showLabel && (
          <span className="text-[8px] font-medium text-muted">/100</span>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Photo thumbnail with graceful placeholder
   ------------------------------------------------------------------ */

export function ItemPhoto({
  src,
  alt,
  className = "",
  size,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  size?: number;
}) {
  if (!src) {
    return (
      <div className={`photo-empty ${className}`}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="opacity-60">
          <path d="M3 8a2 2 0 0 1 2-2h2.5l1.5-2h6l1.5 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
          <circle cx="12" cy="13" r="3.5" />
        </svg>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className={`h-full w-full object-cover ${className}`}
    />
  );
}

/* ------------------------------------------------------------------
   Status tag — a tag-shaped badge with an eyelet hole for item statuses.
   ------------------------------------------------------------------ */

export function StatusTag({
  status,
  className = "",
}: {
  status: { key?: string; label: string; style: string };
  className?: string;
}) {
  return (
    <span className={`status-tag ${status.style} ${className}`} title={status.label}>
      <span className="status-tag-eyelet" aria-hidden="true" />
      <span>{status.label}</span>
    </span>
  );
}

/* ------------------------------------------------------------------
   Category tag — a tag-shaped badge with an eyelet hole for categories.
   ------------------------------------------------------------------ */

export function CategoryTag({
  category,
  subcategory,
  showSubcategory = false,
  onCategoryClick,
  onSubcategoryClick,
  className = "",
}: {
  category: string | null | undefined;
  subcategory?: string | null;
  showSubcategory?: boolean;
  onCategoryClick?: (e: React.MouseEvent) => void;
  onSubcategoryClick?: (e: React.MouseEvent) => void;
  className?: string;
}) {
  const formatted = formatCategory(category);
  const style = getCategoryStyle(category);
  const hasSub = Boolean(subcategory && subcategory.trim());

  if (!hasSub && !showSubcategory) {
    return (
      <span className={`status-tag ${style} ${className}`} title={formatted}>
        <span className="status-tag-eyelet" aria-hidden="true" />
        <span>{formatted}</span>
      </span>
    );
  }

  const subText = hasSub ? subcategory!.trim() : "+ sub";
  const subStyle = hasSub
    ? getSubcategoryStyle(subcategory, category)
    : "bg-wash text-muted/80";

  return (
    <span
      className={`status-tag !p-0 max-w-full overflow-hidden ${className}`}
      title={hasSub ? `${formatted} > ${subText}` : formatted}
    >
      <span
        onClick={onCategoryClick}
        className={`inline-flex min-w-0 items-center h-full pl-[11px] pr-1.5 ${style} ${
          onCategoryClick ? "cursor-pointer hover:opacity-85 transition-opacity" : ""
        }`}
        title={onCategoryClick ? "Click to edit category" : formatted}
      >
        <span className="status-tag-eyelet" aria-hidden="true" />
        <span className="truncate">{formatted}</span>
      </span>
      <span
        onClick={onSubcategoryClick}
        className={`inline-flex min-w-0 items-center h-full pl-1.5 pr-2 ${subStyle} ${
          onSubcategoryClick ? "cursor-pointer hover:opacity-85 transition-opacity" : ""
        } ${!hasSub ? "font-normal italic" : ""}`}
        title={onSubcategoryClick ? "Click to edit subcategory" : subText}
      >
        <span className="truncate">{subText}</span>
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------
   Quality icon — green arrow up (high/top), yellow - (medium),
   red down (budget/low).
   ------------------------------------------------------------------ */

export function QualityIcon({ quality }: { quality?: string | null }) {
  if (!quality || !quality.trim()) return <span className="text-muted">—</span>;
  const q = quality.trim().toLowerCase();
  if (q === "high" || q === "top") {
    return (
      <span
        className="inline-flex items-center text-accent font-medium"
        title="High quality"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 19V5M5 12l7-7 7 7" />
        </svg>
        <span className="sr-only">High</span>
      </span>
    );
  }
  if (q === "medium" || q === "med") {
    return (
      <span
        className="inline-flex items-center text-warn font-bold"
        title="Medium quality"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12h14" />
        </svg>
        <span className="sr-only">Medium</span>
      </span>
    );
  }
  if (q === "low" || q === "budget") {
    return (
      <span
        className="inline-flex items-center text-danger font-medium"
        title="Budget / Low quality"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 5v14M5 12l7 7 7-7" />
        </svg>
        <span className="sr-only">Budget/Low</span>
      </span>
    );
  }
  return <span className="text-ink-soft text-[13px]">{quality}</span>;
}

/* ------------------------------------------------------------------
   Pagination component — 15 items per page with page numbers & arrows
   ------------------------------------------------------------------ */

/** Rows on one page of every list. */
export const PAGE_SIZE = 15;

export function Pagination({
  currentPage,
  totalItems,
  pageSize = PAGE_SIZE,
  onPageChange,
  className = "",
}: {
  currentPage: number;
  totalItems: number;
  pageSize?: number;
  onPageChange: (page: number) => void;
  className?: string;
}) {
  if (totalItems === 0) return null;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const startItem = (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalItems);

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (currentPage > 3) pages.push("...");
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (currentPage < totalPages - 2) pages.push("...");
      pages.push(totalPages);
    }
    return pages;
  };

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-xs text-muted ${className}`}
    >
      <div>
        Showing <span className="font-semibold text-ink">{startItem}</span>–
        <span className="font-semibold text-ink">{endItem}</span> of{" "}
        <span className="font-semibold text-ink">{totalItems}</span> items
      </div>

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage <= 1}
            className="min-h-[38px] rounded-lg border border-line bg-paper px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-wash disabled:cursor-not-allowed disabled:opacity-40"
          >
            Previous
          </button>

          {getPageNumbers().map((p, idx) =>
            typeof p === "number" ? (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                className={`min-w-[38px] min-h-[38px] rounded-lg px-2.5 text-sm font-medium transition-colors ${
                  currentPage === p
                    ? "bg-brand text-brand-fg shadow-sm"
                    : "border border-line bg-paper text-ink hover:bg-wash"
                }`}
              >
                {p}
              </button>
            ) : (
              <span key={`ellipsis-${idx}`} className="px-1.5 text-sm text-muted">
                …
              </span>
            )
          )}

          <button
            type="button"
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage >= totalPages}
            className="min-h-[38px] rounded-lg border border-line bg-paper px-3.5 py-2 text-sm font-medium text-ink transition-colors hover:bg-wash disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
