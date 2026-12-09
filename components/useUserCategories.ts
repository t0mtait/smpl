"use client";

import { useCallback, useEffect, useState } from "react";

export type UserCategoryGroup = {
  category: string;
  subcategories: string[];
};

/**
 * Loads the signed-in user's custom categories/subcategories (or uses
 * server-rendered initial data to avoid a client round-trip) and provides a
 * helper for building subcategory `<option>` lists.
 */
export function useUserCategories(initial?: UserCategoryGroup[]) {
  const [userCategories, setUserCategories] = useState<UserCategoryGroup[]>(initial ?? []);

  useEffect(() => {
    if (initial && initial.length > 0) return;
    let active = true;
    fetch("/api/user/categories")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.categories?.length) {
          setUserCategories(data.categories);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [initial]);

  const subOptions = useCallback(
    (cat: string, current?: string | null) => {
      const opts = userCategories.find((u) => u.category === cat)?.subcategories || [];
      return current && !opts.includes(current) ? [current, ...opts] : opts;
    },
    [userCategories]
  );

  return { userCategories, subOptions };
}
