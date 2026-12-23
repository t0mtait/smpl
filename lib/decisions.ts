/**
 * What someone's wishlist decisions say about them. Pure: no database.
 */

export interface DecisionRow {
  outcome: "skipped" | "bought";
  /** "" = unknown (rows from before decisions were recorded in full). */
  category: string;
  cooldownDays: number | null;
  daysWaited: number | null;
}

export interface DecisionInsights {
  decided: number;
  skipped: number;
  /** Whole percent. */
  skipRate: number;
  /** Purchases made before the cooldown ended... */
  boughtEarly: number;
  /** ...out of those where the wait is known. */
  boughtWithKnownWait: number;
  categories: { category: string; decided: number; skipped: number; skipRate: number }[];
}

/** A category needs this many decisions before its rate says anything. */
export const MIN_DECISIONS = 5;
const MAX_CATEGORIES = 5;

const percent = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 100));

export function decisionInsights(rows: DecisionRow[]): DecisionInsights {
  const skipped = rows.filter((r) => r.outcome === "skipped").length;
  const timed = rows.filter((r) => r.outcome === "bought" && r.daysWaited !== null && r.cooldownDays !== null);

  const byCategory = new Map<string, { decided: number; skipped: number }>();
  for (const r of rows) {
    if (!r.category) continue;
    const entry = byCategory.get(r.category) ?? { decided: 0, skipped: 0 };
    entry.decided++;
    if (r.outcome === "skipped") entry.skipped++;
    byCategory.set(r.category, entry);
  }

  return {
    decided: rows.length,
    skipped,
    skipRate: percent(skipped, rows.length),
    boughtEarly: timed.filter((r) => r.daysWaited! < r.cooldownDays!).length,
    boughtWithKnownWait: timed.length,
    categories: [...byCategory.entries()]
      .filter(([, c]) => c.decided >= MIN_DECISIONS)
      .map(([category, c]) => ({ category, ...c, skipRate: percent(c.skipped, c.decided) }))
      .sort((a, b) => b.decided - a.decided || a.category.localeCompare(b.category))
      .slice(0, MAX_CATEGORIES),
  };
}
