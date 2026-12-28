"use client";

export type Metric = "count" | "value";

/** The Count / Value switch of a chart. */
export function MetricToggle({
  value,
  onChange,
  label,
}: {
  value: Metric;
  onChange: (metric: Metric) => void;
  /** What the switch is for, for screen readers. */
  label: string;
}) {
  return (
    <div className="inline-flex rounded-lg border border-line p-0.5 text-xs shrink-0" role="group" aria-label={label}>
      {(["count", "value"] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={value === m}
          onClick={() => onChange(m)}
          className={`rounded-md px-2 py-1 ${value === m ? "bg-accent-soft text-accent" : "text-muted"}`}
        >
          {m === "count" ? "Count" : "Value"}
        </button>
      ))}
    </div>
  );
}
