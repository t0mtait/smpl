/** Shared database row types. Pure types: safe to import anywhere. */

/**
 * "closed" is a fourth terminal state: the item is gone from the inventory
 * but we never recorded how it went. The source inventory uses "Close" for
 * items that stopped being tracked without a sale, donation or disposal —
 * inventing one of those three would be a claim we cannot back up.
 */
export type ItemStatus =
  | "owned"
  | "sold"
  | "donated"
  | "disposed"
  | "closed"
  | "purgatory"
  | "heavy_use"
  | "occasional_use"
  | "rare_use"
  | "offloaded";
export type Priority = "auto" | "keep" | "get_rid";
export type Disposition = "sold" | "donated" | "disposed" | "closed";
export type UseFrequency = "daily" | "weekly" | "monthly" | "seasonal" | "rare" | "never" | "unknown";

export interface Item {
  id: number;
  ownerId: number;
  name: string;
  brand: string;
  category: string;
  subcategory: string;
  quality: string;
  description: string;
  location: string;
  purchaseDate: string | null;
  offloadedDate?: string | null;
  purgatoryDate?: string | null;
  disposalAmount?: number | null;
  purchasePrice: number | null;
  currentValue: number | null;
  status: ItemStatus;
  lastUsedAt: string | null;
  useFrequency: UseFrequency;
  photoPath: string | null;
  photoSource: "auto" | "";
  photoCredit: string;
  photoCreditUrl: string;
  priority: Priority;
  createdAt: string;
  updatedAt: string;
}

/** What the command palette needs to find an owned item. */
export interface SearchItem {
  id: number;
  name: string;
  brand: string;
  category: string;
  currentValue: number | null;
  location: string;
}

export interface Disposal {
  id: number;
  itemId: number;
  disposition: Disposition;
  disposedAt: string;
  amount: number | null;
  channel: string;
  notes: string;
}

export interface User {
  id: number;
  email: string;
  name: string;
  avatarPath?: string | null;
  currency: string;
  /** IANA timezone from the browser; "" until known. */
  timezone: string;
  autoPhotos: boolean;
  /** Public share token. Absent until the owner shares for the first time. */
  shareToken?: string | null;
  plan: "free" | "premium";
  subscriptionInterval?: "monthly" | "yearly" | "trial" | null;
  subscriptionRenewsAt?: string | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  /** True when the account has a password (OAuth-only accounts do not). */
  hasPassword?: boolean;
  createdAt: string;
}

export interface OAuthAccount {
  id: number;
  userId: number;
  provider: string;
  providerId: string;
  email: string;
  createdAt: string;
}

export interface ItemInput {
  name: string;
  brand?: string;
  category: string;
  subcategory?: string;
  quality?: string;
  description: string;
  location: string;
  purchaseDate: string | null;
  offloadedDate?: string | null;
  purgatoryDate?: string | null;
  disposalAmount?: number | null;
  purchasePrice: number | null;
  currentValue: number | null;
  status: ItemStatus;
  lastUsedAt: string | null;
  useFrequency: UseFrequency;
  photoPath: string | null;
  priority: Priority;
}

export interface WishlistItem {
  id: number;
  ownerId: number;
  name: string;
  category: string;
  subcategory: string;
  price: number | null;
  url: string;
  notes: string;
  priority: number;
  cooldownDays: number;
  photoPath: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WishlistInput {
  name: string;
  category?: string;
  subcategory?: string;
  price?: number | null;
  url?: string;
  notes?: string;
  priority?: number | string;
  cooldownDays?: number | string;
}

export interface UserCategoryRow {
  id: number;
  userId: number;
  category: string;
  subcategory: string;
  createdAt: string;
}

export interface AnalyticsSummary {
  days: number;
  counts: Record<string, number>;
  totalUsers: number;
  day7RetainedUsers: number;
}

/** What became of one wishlist item. */
export interface WishlistDecision {
  id: number;
  outcome: "skipped" | "bought";
  name: string;
  /** "" when unknown. */
  category: string;
  subcategory: string;
  price: number | null;
  paidPrice: number | null;
  cooldownDays: number | null;
  daysWaited: number | null;
  itemId: number | null;
  decidedAt: string;
}

/** A wishlist item the user decided not to buy ("money not spent"). */
export interface AvoidedWishlistItem {
  id: number;
  name: string;
  price: number | null;
  createdAt: string;
}
