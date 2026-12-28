"use client";

import { useCallback } from "react";

export type UserCategoryGroup = {
  category: string;
  subcategories: string[];
};

/**
 * The signed-in user's categories and subcategories, with a helper for building
 * subcategory `<option>` lists. They come from the server with the page, even
 * when empty, and `router.refresh()` brings new ones.
 */
export function useUserCategories(userCategories: UserCategoryGroup[]) {
  const subOptions = useCallback(
    (cat: string, current?: string | null) => {
      const opts = userCategories.find((u) => u.category === cat)?.subcategories || [];
      return current && !opts.includes(current) ? [current, ...opts] : opts;
    },
    [userCategories]
  );

  return { userCategories, subOptions };
}
