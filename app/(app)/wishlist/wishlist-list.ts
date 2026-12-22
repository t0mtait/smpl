import type { WishlistItem } from "@/lib/db";
import { daysSinceDate } from "@/lib/dates";

export const DEFAULT_COOLDOWN_DAYS = 30;

export type WishlistSortKey = "name" | "priority" | "category" | "price" | "url" | "waiting";
export type SortDirection = "asc" | "desc";

export interface WishlistFilters {
  query: string;
  priority: string;
  category: string;
  subcategory: string;
}

export function filterAndSortWishlist(
  items: WishlistItem[],
  filters: WishlistFilters,
  sort: { key: WishlistSortKey; direction: SortDirection }
): WishlistItem[] {
  const { query, priority: priorityFilter, category: categoryFilter, subcategory: subcategoryFilter } = filters;
  let list = items;
  if (query.trim()) {
    const q = query.toLowerCase().trim();
    list = list.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        (i.subcategory && i.subcategory.toLowerCase().includes(q)) ||
        i.notes.toLowerCase().includes(q) ||
        i.url.toLowerCase().includes(q)
    );
  }
  if (priorityFilter === "high") list = list.filter((i) => i.priority >= 70);
  else if (priorityFilter === "medium") list = list.filter((i) => i.priority >= 40 && i.priority < 70);
  else if (priorityFilter === "low") list = list.filter((i) => i.priority < 40);
  if (categoryFilter !== "all") {
    list = list.filter((i) => i.category === categoryFilter);
    if (subcategoryFilter !== "all") list = list.filter((i) => (i.subcategory || "") === subcategoryFilter);
  }

  const dir = sort.direction === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    if (sort.key === "name") return a.name.localeCompare(b.name) * dir;
    if (sort.key === "priority") return (a.priority - b.priority) * dir;
    if (sort.key === "category") {
      const cmp = a.category.localeCompare(b.category);
      return cmp !== 0 ? cmp * dir : (a.subcategory || "").localeCompare(b.subcategory || "") * dir;
    }
    if (sort.key === "price") {
      const pA = a.price ?? -1;
      const pB = b.price ?? -1;
      return pA === pB ? 0 : (pA - pB) * dir;
    }
    if (sort.key === "url") return (a.url || "").localeCompare(b.url || "") * dir;
    if (sort.key === "waiting") {
      const pctA = (daysSinceDate(a.createdAt.slice(0, 10)) ?? 0) / (a.cooldownDays || DEFAULT_COOLDOWN_DAYS);
      const pctB = (daysSinceDate(b.createdAt.slice(0, 10)) ?? 0) / (b.cooldownDays || DEFAULT_COOLDOWN_DAYS);
      if (pctA !== pctB) return (pctA - pctB) * dir;
      return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dir;
    }
    return 0;
  });
}
