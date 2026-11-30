import type { ReactNode } from "react";
import { formatCategory, getCategoryStyle } from "@/lib/format";

/* ------------------------------------------------------------------
   Score ring — a donut gauge for the 0-100 declutter score.
   ------------------------------------------------------------------ */

export function ScoreRing({
  score,
  size = 64,
  stroke = 6,
  label,
}: {
  score: number;
  size?: number;
  stroke?: number;
  label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score));
  const offset = c * (1 - pct / 100);
  // The tone follows the score: high reads as clay (get rid of it),
  // middling as warn, low as moss (keep it). These are token classes, not
  // baked-in hexes, so the ring follows the palette in both modes — the
  // old literals were light-mode-only and vanished on a dark background.
  const tone = pct >= 70 ? "stroke-clay" : pct >= 40 ? "stroke-warn" : "stroke-accent";

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-line"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          className={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tabular text-[15px] font-semibold leading-none text-ink">{Math.round(pct)}</span>
        {label ? <span className="mt-0.5 text-[8px] font-semibold uppercase tracking-wider text-muted">{label}</span> : null}
      </div>
    </div>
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
   Stat tile
   ------------------------------------------------------------------ */

export function StatTile({
  label,
  value,
  sub,
  icon,
  tone = "neutral",
  href,
  className = "",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  tone?: "neutral" | "moss" | "clay";
  href?: string;
  className?: string;
}) {
  const tones = {
    neutral: "bg-paper text-muted",
    moss: "bg-accent-soft text-accent",
    clay: "bg-clay-soft text-clay",
  };

  const inner = (
    <div className="flex flex-col justify-between h-full">
      <div className="flex items-start justify-between gap-3">
        <span className="eyebrow">{label}</span>
        {icon ? (
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${tones[tone]}`}>
            {icon}
          </span>
        ) : null}
      </div>
      <div className="mt-2 sm:mt-3 text-ink">{value}</div>
      {sub ? <div className="mt-1 text-[13px] leading-snug text-muted">{sub}</div> : null}
    </div>
  );

  const cls = `card card-hover block p-5 ${className}`;
  return href ? (
    <a href={href} className={cls}>
      {inner}
    </a>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/* ------------------------------------------------------------------
   Bar chart — horizontal, used for category / frequency breakdowns.
   ------------------------------------------------------------------ */

export function BarRow({
  label,
  value,
  max,
  suffix,
  valueDisplay,
  tone = "moss",
}: {
  label: string;
  value: number;
  max: number;
  suffix?: string;
  valueDisplay?: string;
  tone?: "moss" | "clay" | "ink";
}) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  const tones = {
    moss: "bg-accent-mark",
    clay: "bg-clay-mark",
    ink: "bg-chart-ink",
  };

  const display = valueDisplay ?? (value > 0 ? `$${Math.round(value).toLocaleString()}` : "$0");

  return (
    <div className="group">
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="truncate text-ink-soft group-hover:text-accent transition-colors">{label}</span>
        <span className="tabular shrink-0 font-medium text-ink">
          {display}
          {suffix ? <span className="ml-0.5 text-muted">{suffix}</span> : null}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-wash">
        <div
          className={`h-full rounded-full ${tones[tone]} transition-all duration-500`}
          style={{ width: `${Math.max(pct, value > 0 ? 3 : 0)}%` }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------
   Sparkline / earnings chart
   ------------------------------------------------------------------ */

function formatMonthLabel(m: string): string {
  const parts = m.split("-");
  if (parts.length === 2) {
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const idx = parseInt(parts[1], 10) - 1;
    if (idx >= 0 && idx < 12) {
      return monthNames[idx];
    }
  }
  return m;
}

export function EarningsChart({ data }: { data: { month: string; amount: number }[] }) {
  if (!data.length) {
    return (
      <div className="flex h-36 items-center justify-center text-sm text-muted">
        No sales yet — the chart fills in as things find new homes.
      </div>
    );
  }

  const w = 640;
  const h = 160;
  const pad = { top: 16, right: 12, bottom: 24, left: 52 };
  const max = Math.max(...data.map((d) => d.amount), 1);
  const innerW = w - pad.left - pad.right;
  const innerH = h - pad.top - pad.bottom;

  const x = (i: number) =>
    pad.left + (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;

  const line = data.map((d, i) => `${i === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${y(d.amount).toFixed(1)}`).join(" ");
  const area = `${line} L ${x(data.length - 1).toFixed(1)} ${(pad.top + innerH).toFixed(1)} L ${x(0).toFixed(1)} ${(
    pad.top + innerH
  ).toFixed(1)} Z`;

  const ticks = [0, 0.33, 0.66, 1].map((f) => Math.round(max * f));

  return (
    <div className="w-full overflow-hidden">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Earnings by month">
        <defs>
          {/* The stops inherit `color` from this element, so `currentColor`
              resolves to the accent token and the gradient follows the
              palette in both modes. */}
          <linearGradient id="earnFill" x1="0" y1="0" x2="0" y2="1" className="text-accent">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {ticks.map((t, i) => (
          <g key={i}>
            <line
              x1={pad.left}
              x2={w - pad.right}
              y1={y(t)}
              y2={y(t)}
              className="stroke-line"
              strokeWidth="1"
            />
            <text
              x={pad.left - 8}
              y={y(t) + 4}
              textAnchor="end"
              fontSize="10"
              className="tabular fill-chart-ink"
            >
              ${t}
            </text>
          </g>
        ))}

        <path d={area} fill="url(#earnFill)" />
        <path
          d={line}
          fill="none"
          className="stroke-accent"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {data.map((d, i) => (
          <g key={i}>
            <circle
              cx={x(i)}
              cy={y(d.amount)}
              r="4"
              className="fill-card stroke-accent"
              strokeWidth="2"
            />
            <text
              x={x(i)}
              y={h - 8}
              textAnchor="middle"
              fontSize="11"
              className="fill-chart-ink"
            >
              {formatMonthLabel(d.month)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------
   Possessions over time chart
   ------------------------------------------------------------------ */

function formatQuarterLabel(q: string): string {
  const m = /^Q([1-4])\s*(?:20)?(\d{2})$/i.exec(q.trim());
  if (m) {
    return `Q${m[1]} '${m[2]}`;
  }
  return q;
}

export function PossessionsChart({ data }: { data: { quarter: string; count: number }[] }) {
  if (!data.length || data.every((d) => d.count === 0)) {
    return (
      <div className="flex h-36 items-center justify-center text-sm text-muted">
        No possession history yet — the chart fills in as you track your items.
      </div>
    );
  }

  const w = 640;
  const h = 160;
  const pad = { top: 16, right: 16, bottom: 24, left: 44 };
  const max = Math.max(...data.map((d) => d.count), 1);
  const innerW = w - pad.left - pad.right;
  const innerH = h - pad.top - pad.bottom;

  const x = (i: number) =>
    pad.left + (data.length === 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;

  const line = data.map((d, i) => `${i === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${y(d.count).toFixed(1)}`).join(" ");
  const area = `${line} L ${x(data.length - 1).toFixed(1)} ${(pad.top + innerH).toFixed(1)} L ${x(0).toFixed(1)} ${(
    pad.top + innerH
  ).toFixed(1)} Z`;

  const ticks = [0, 0.33, 0.66, 1].map((f) => Math.round(max * f));

  return (
    <div className="w-full overflow-hidden">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Possessions over time">
        <defs>
          <linearGradient id="possessFill" x1="0" y1="0" x2="0" y2="1" className="text-accent">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {ticks.map((t, i) => (
          <g key={i}>
            <line
              x1={pad.left}
              x2={w - pad.right}
              y1={y(t)}
              y2={y(t)}
              className="stroke-line"
              strokeWidth="1"
            />
            <text
              x={pad.left - 8}
              y={y(t) + 4}
              textAnchor="end"
              fontSize="10"
              className="tabular fill-chart-ink"
            >
              {t}
            </text>
          </g>
        ))}

        <path d={area} fill="url(#possessFill)" />
        <path
          d={line}
          fill="none"
          className="stroke-accent"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {data.map((d, i) => (
          <g key={i}>
            <circle
              cx={x(i)}
              cy={y(d.count)}
              r="4"
              className="fill-card stroke-accent"
              strokeWidth="2"
            >
              <title>{d.quarter}: {d.count} item{d.count === 1 ? "" : "s"}</title>
            </circle>
            <text
              x={x(i)}
              y={h - 8}
              textAnchor="middle"
              fontSize="11"
              className="fill-chart-ink"
            >
              {formatQuarterLabel(d.quarter)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------
   Quarterly Change Double Plot Chart (% Value vs % Items)
   ------------------------------------------------------------------ */

export { QuarterlyChangeChart } from "./QuarterlyChangeChart";

/* ------------------------------------------------------------------
   Empty state
   ------------------------------------------------------------------ */

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon?: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      {icon ? (
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-paper text-ink-faint">
          {icon}
        </div>
      ) : null}
      <h3 className="display text-xl">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">{body}</p>
      {action ? <div className="mt-5">{action}</div> : null}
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
}: {
  src?: string | null;
  alt: string;
  className?: string;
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
    <img src={src} alt={alt} className={`h-full w-full object-cover ${className}`} />
  );
}

/* ------------------------------------------------------------------
   Section heading — the eyebrow + serif title pairing used across
   the app's panels.
   ------------------------------------------------------------------ */

export function SectionHeading({
  eyebrow,
  title,
  sub,
  action,
}: {
  eyebrow?: string;
  title: string;
  sub?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow mb-1.5">{eyebrow}</p> : null}
        <h2 className="display text-xl tracking-[-0.01em]">{title}</h2>
        {sub ? <p className="mt-1 text-[13px] leading-snug text-muted">{sub}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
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
  className = "",
}: {
  category: string | null | undefined;
  className?: string;
}) {
  const formatted = formatCategory(category);
  const style = getCategoryStyle(category);
  return (
    <span className={`status-tag ${style} ${className}`} title={formatted}>
      <span className="status-tag-eyelet" aria-hidden="true" />
      <span>{formatted}</span>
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
        className="inline-flex items-center text-emerald-600 dark:text-emerald-400 font-medium"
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
        className="inline-flex items-center text-amber-500 dark:text-amber-400 font-bold"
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
        className="inline-flex items-center text-red-500 dark:text-red-400 font-medium"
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
   Pagination component — 10 items per page with page numbers & arrows
   ------------------------------------------------------------------ */

export function Pagination({
  currentPage,
  totalItems,
  pageSize = 10,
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
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage <= 1}
            className="rounded-md border border-line bg-paper px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-wash disabled:cursor-not-allowed disabled:opacity-40"
          >
            Previous
          </button>

          {getPageNumbers().map((p, idx) =>
            typeof p === "number" ? (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                className={`min-w-[28px] h-7 rounded-md px-1.5 text-xs font-medium transition-colors ${
                  currentPage === p
                    ? "bg-brand text-brand-fg shadow-sm"
                    : "border border-line bg-paper text-ink hover:bg-wash"
                }`}
              >
                {p}
              </button>
            ) : (
              <span key={`ellipsis-${idx}`} className="px-1 text-muted">
                …
              </span>
            )
          )}

          <button
            type="button"
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage >= totalPages}
            className="rounded-md border border-line bg-paper px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-wash disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
