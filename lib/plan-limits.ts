/**
 * Free-plan category caps. Account, the categories API, and the tests
 * all read these so the screen and the 403 stay the same numbers.
 */

export const FREE_CATEGORY_LIMIT = 5;
export const FREE_SUBCATEGORY_LIMIT = 2;

export const FREE_CATEGORY_LIMIT_ERROR =
  "Free plan is limited to 5 categories. Upgrade to Pro for unlimited categories.";

export const FREE_SUBCATEGORY_LIMIT_ERROR =
  "Free plan is limited to 2 subcategories per category. Upgrade to Pro for unlimited subcategories.";

export function categoryAddBlocked(plan: "free" | "premium", existingCount: number): boolean {
  return plan !== "premium" && existingCount >= FREE_CATEGORY_LIMIT;
}

export function subcategoryAddBlocked(plan: "free" | "premium", existingCount: number): boolean {
  return plan !== "premium" && existingCount >= FREE_SUBCATEGORY_LIMIT;
}
