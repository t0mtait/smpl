"use client";

import { useTimezone } from "@/components/TimezoneProvider";
import { useState } from "react";
import type { Item } from "@/lib/db";
import { getCurrencySymbol } from "@/lib/format";
import { todayIn } from "@/lib/dates";
import { IconCheck, IconFlame } from "@/components/icons";
import { handleFormQuickSave } from "@/lib/keyboard";

type Outcome = "sold" | "donated" | "disposed";

const OUTCOMES: { value: Outcome; label: string }[] = [
  { value: "sold", label: "Sold" },
  { value: "donated", label: "Donated" },
  { value: "disposed", label: "Disposed" },
];

export default function OffloadModal({
  item,
  onClose,
  onOffload,
}: {
  item: Item;
  onClose: () => void;
  onOffload: (item: Item, details: Record<string, unknown>) => void;
}) {
  const tz = useTimezone();
  const currencySymbol = getCurrencySymbol();
  const [outcome, setOutcome] = useState<Outcome>("sold");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => todayIn(tz));
  const [notes, setNotes] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onOffload(item, {
      disposition: outcome,
      // Blank stays null (not recorded); only a sale keeps an amount.
      amount: outcome === "sold" && amount.trim() !== "" ? Number(amount) : null,
      date: date || todayIn(tz),
      notes: notes.trim(),
    });
  };

  return (
    <div className="dialog fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="card dialog-card w-full max-w-md border border-line bg-card p-6 shadow-xl">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-clay-soft text-clay">
            <IconFlame width={18} height={18} />
          </span>
          <h2 className="display text-xl">Offload item</h2>
        </div>
        <p className="mt-1 text-sm text-muted">
          What happened to <strong className="text-ink">{item.name}</strong>?
        </p>

        <form onSubmit={handleSubmit} onKeyDown={handleFormQuickSave} className="mt-5 space-y-4">
          <div role="radiogroup" aria-label="Outcome" className="grid grid-cols-3 gap-2">
            {OUTCOMES.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={outcome === o.value}
                onClick={() => setOutcome(o.value)}
                className={`rounded-full border px-3 py-2 text-sm sm:rounded-lg font-medium transition-colors ${
                  outcome === o.value
                    ? "border-accent bg-accent-soft text-accent max-sm:border-brand max-sm:bg-brand max-sm:text-brand-fg"
                    : "border-line text-muted hover:text-ink max-sm:border-line-strong max-sm:text-ink"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>

          {outcome === "sold" && (
            <div>
              <label className="label" htmlFor="offload-amount">
                Sale price ({currencySymbol})
              </label>
              <input
                id="offload-amount"
                type="number"
                min="0"
                step="any"
                className="input tabular"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Leave blank if not recorded"
              />
            </div>
          )}

          <div>
            <label className="label" htmlFor="offload-date">
              Date
            </label>
            <input id="offload-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>

          <div>
            <label className="label" htmlFor="offload-notes">
              Notes (optional)
            </label>
            <input
              id="offload-notes"
              type="text"
              className="input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Marketplace, charity shop, etc."
            />
          </div>

          <div className="dialog-actions mt-6 flex justify-end gap-2 pt-2">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-clay" title="Confirm (⌘+Enter / Ctrl+Enter)">
              <IconCheck width={15} height={15} />
              Confirm
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
