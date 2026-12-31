export const PURGATORY_LIMIT_DAYS = 30;

/** Circular progress that fills completely at 30 days in purgatory. */
export default function DaysRing({ days }: { days: number | null }) {
  if (days === null) return <span>—</span>;
  const d = Math.max(0, days);
  const pct = Math.min(d / PURGATORY_LIMIT_DAYS, 1);
  const r = 18.5;
  const c = 2 * Math.PI * r;
  const full = d >= PURGATORY_LIMIT_DAYS;
  return (
    <span
      className="inline-flex items-center justify-end"
      title={`${d} ${d === 1 ? "day" : "days"} in purgatory${full ? " — time to decide" : ` · ${PURGATORY_LIMIT_DAYS - d} to go`}`}
    >
      <span className="relative inline-flex h-10 w-10 items-center justify-center">
        <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90" aria-hidden="true">
          <circle cx="22" cy="22" r={r} fill="none" strokeWidth="3" className="stroke-line" />
          <circle
            cx="22"
            cy="22"
            r={r}
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={`${pct * c} ${c}`}
            className={full ? "stroke-clay" : "stroke-accent"}
          />
        </svg>
        <span className={`tabular relative text-xs font-semibold ${full ? "text-clay" : "text-ink"}`}>
          {d}
        </span>
      </span>
    </span>
  );
}
