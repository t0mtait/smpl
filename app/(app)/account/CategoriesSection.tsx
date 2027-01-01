"use client";

import { useState } from "react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { CategoryIconButton, CategoryIconDialog, type IconTarget } from "./CategoryIconDialog";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { IconChevronDown, IconPlus } from "@/components/icons";
import { formatCategory, getCategoryStyle } from "@/lib/format";
import {
  FREE_CATEGORY_LIMIT,
  FREE_SUBCATEGORY_LIMIT,
  FREE_SUBCATEGORY_LIMIT_ERROR,
} from "@/lib/plan-limits";

export interface UserCategoryData {
  category: string;
  subcategories: string[];
}

interface CategoriesSectionProps {
  categories: UserCategoryData[];
  isPro: boolean;
  busy: boolean;
  error: string | null;
  onCategoriesChange: Dispatch<SetStateAction<UserCategoryData[]>>;
  /** Reports a client-side validation problem in the shared error banner. */
  onError: (message: string | null) => void;
  /** Posts one action to /api/user/categories and reports whether it worked. */
  mutateCategories: (body: Record<string, unknown>) => Promise<boolean>;
}

export default function CategoriesSection({
  categories,
  isPro,
  busy,
  error,
  onCategoriesChange,
  onError,
  mutateCategories,
}: CategoriesSectionProps) {
  const [open, setOpen] = useState(false);
  const [iconTarget, setIconTarget] = useState<IconTarget | null>(null);
  // New category input
  const [newCatName, setNewCatName] = useState("");
  // Editing category
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState("");

  // Subcategory inputs keyed by category
  const [newSubcatNames, setNewSubcatNames] = useState<Record<string, string>>({});
  // Editing subcategory: { category: string, oldSub: string }
  const [editingSubcat, setEditingSubcat] = useState<{ category: string; oldSub: string } | null>(null);
  const [editSubcatName, setEditSubcatName] = useState("");
  // Auto-collapse each category by default: empty object means all collapsed
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});
  const toggleCatExpand = (cat: string) => {
    setExpandedCats((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  // Confirmation dialogs
  const [catToDelete, setCatToDelete] = useState<string | null>(null);
  const [subcatToDelete, setSubcatToDelete] = useState<{ category: string; sub: string } | null>(null);

  // Highlight the subcategory that was just added
  const [justAddedSubcat, setJustAddedSubcat] = useState<{ category: string; sub: string } | null>(null);

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const ok = await mutateCategories({ action: "add_category", category: newCatName.trim() });
    if (ok) setNewCatName("");
  };

  const handleRenameCategory = async (oldCategory: string) => {
    if (!editCatName.trim() || editCatName.trim().toLowerCase() === oldCategory.toLowerCase()) {
      setEditingCat(null);
      return;
    }
    const ok = await mutateCategories({
      action: "rename_category",
      oldCategory,
      newCategory: editCatName.trim(),
    });
    if (ok) setEditingCat(null);
  };

  const handleConfirmDeleteCategory = async () => {
    if (!catToDelete) return;
    await mutateCategories({ action: "delete_category", category: catToDelete });
    setCatToDelete(null);
  };

  const handleAddSubcategory = async (category: string) => {
    const sub = (newSubcatNames[category] || "").trim();
    if (!sub || busy) return;

    // Check if subcategory already exists (case-insensitive)
    const catObj = categories.find((c) => c.category.toLowerCase() === category.toLowerCase());
    if (catObj && catObj.subcategories.some((s) => s.toLowerCase() === sub.toLowerCase())) {
      onError(`Subcategory "${sub}" already exists in ${formatCategory(category)}`);
      const existingMatch = catObj.subcategories.find((s) => s.toLowerCase() === sub.toLowerCase());
      if (existingMatch) {
        setJustAddedSubcat({ category, sub: existingMatch });
        setTimeout(() => setJustAddedSubcat(null), 2500);
      }
      return;
    }

    // Free tier limitation check
    if (!isPro && catObj && catObj.subcategories.length >= FREE_SUBCATEGORY_LIMIT) {
      onError(FREE_SUBCATEGORY_LIMIT_ERROR);
      return;
    }

    // Ensure category is open/expanded so user sees the addition immediately
    setExpandedCats((prev) => ({ ...prev, [category]: true }));

    // Optimistic UI update: immediately insert the new subcategory in sorted order
    const previousCategories = categories;
    onCategoriesChange((prev) =>
      prev.map((c) => {
        if (c.category.toLowerCase() === category.toLowerCase()) {
          const nextSubs = Array.from(new Set([...c.subcategories, sub])).sort((a, b) =>
            a.localeCompare(b)
          );
          return { ...c, subcategories: nextSubs };
        }
        return c;
      })
    );

    // Clear input field immediately
    setNewSubcatNames((prev) => ({ ...prev, [category]: "" }));

    // Highlight the newly added subcategory pill
    setJustAddedSubcat({ category, sub });
    setTimeout(() => {
      setJustAddedSubcat((curr) => (curr?.category === category && curr?.sub === sub ? null : curr));
    }, 2500);

    const ok = await mutateCategories({
      action: "add_subcategory",
      category,
      subcategory: sub,
    });

    if (!ok) {
      // Rollback on server error
      onCategoriesChange(previousCategories);
      setJustAddedSubcat(null);
    }
  };

  const handleRenameSubcategory = async (category: string, oldSub: string) => {
    const nextSub = editSubcatName.trim();
    if (!nextSub || nextSub === oldSub) {
      setEditingSubcat(null);
      return;
    }
    const previousCategories = categories;

    // Optimistic rename
    onCategoriesChange((prev) =>
      prev.map((c) => {
        if (c.category.toLowerCase() === category.toLowerCase()) {
          const nextSubs = c.subcategories.map((s) => (s === oldSub ? nextSub : s)).sort((a, b) => a.localeCompare(b));
          return { ...c, subcategories: nextSubs };
        }
        return c;
      })
    );
    setEditingSubcat(null);

    const ok = await mutateCategories({
      action: "rename_subcategory",
      category,
      oldSubcategory: oldSub,
      newSubcategory: nextSub,
    });
    if (!ok) {
      onCategoriesChange(previousCategories);
    }
  };

  const handleConfirmDeleteSubcategory = async () => {
    if (!subcatToDelete) return;
    const { category, sub } = subcatToDelete;
    const previousCategories = categories;

    // Optimistic delete
    onCategoriesChange((prev) =>
      prev.map((c) => {
        if (c.category.toLowerCase() === category.toLowerCase()) {
          return { ...c, subcategories: c.subcategories.filter((s) => s !== sub) };
        }
        return c;
      })
    );
    setSubcatToDelete(null);

    const ok = await mutateCategories({
      action: "delete_subcategory",
      category,
      subcategory: sub,
    });
    if (!ok) {
      onCategoriesChange(previousCategories);
    }
  };

  return (
    <>
      <div>
        <h3 className="text-sm font-medium text-ink">
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="flex min-h-[44px] w-full items-center gap-2 text-left hover:text-accent"
          >
            Categories
            {!isPro ? (
              <span className="rounded-full bg-wash px-2 py-0.5 text-[10px] font-medium text-muted">
                Free: {categories.length}/{FREE_CATEGORY_LIMIT}
              </span>
            ) : (
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent">
                Pro: Unlimited
              </span>
            )}
            <IconChevronDown
              aria-hidden="true"
              width={14}
              height={14}
              className={`ml-auto shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
            />
          </button>
        </h3>

        <div hidden={!open} className="pb-2">
          <form onSubmit={handleAddCategory} className="mt-2 flex items-center gap-2">
            <input
              type="text"
              aria-label="New category"
              placeholder={!isPro && categories.length >= FREE_CATEGORY_LIMIT ? `Limit (${FREE_CATEGORY_LIMIT}/${FREE_CATEGORY_LIMIT})` : "New category…"}
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              disabled={!isPro && categories.length >= FREE_CATEGORY_LIMIT}
              className="input h-9 min-w-0 flex-1 py-1.5 text-xs sm:text-sm"
            />
            <button
              type="submit"
              disabled={busy || !newCatName.trim() || (!isPro && categories.length >= FREE_CATEGORY_LIMIT)}
              className="btn-primary h-9 shrink-0 px-3 text-xs"
            >
              <IconPlus width={12} height={12} />
              Add
            </button>
          </form>

          {!isPro && categories.length > FREE_CATEGORY_LIMIT && (
            <p className="mt-2 text-[11px] text-muted">
              All your {categories.length} custom categories and subcategories are safely stored. Creating new categories is paused until you upgrade to Pro or reduce below the free limit.
            </p>
          )}

          {error && (
            <div className="mt-3 rounded-lg border border-danger-line bg-danger-soft p-2.5 text-xs text-danger">
              {error}
            </div>
          )}

          <div className="mt-3 space-y-2">
            {categories.length === 0 ? (
              <p className="text-xs text-muted py-6 text-center">No categories configured yet.</p>
            ) : (
              categories.map((c) => {
                const isEditing = editingCat === c.category;
                const isExpanded = Boolean(expandedCats[c.category]);
                const style = getCategoryStyle(c.category);

                return (
                  <div
                    key={c.category}
                    className="rounded-lg border border-line bg-paper p-2.5 sm:p-2.5 transition-all"
                  >
                    {/* Category Header Row */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input
                              type="text"
                              autoFocus
                              value={editCatName}
                              onChange={(e) => setEditCatName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleRenameCategory(c.category);
                                if (e.key === "Escape") setEditingCat(null);
                              }}
                              className="input py-1 px-2.5 sm:py-0.5 sm:px-2 text-xs h-8 sm:h-7 w-36 sm:w-32"
                            />
                            <button
                              type="button"
                              onClick={() => handleRenameCategory(c.category)}
                              disabled={busy}
                              className="btn-primary text-xs sm:text-[11px] py-1 px-2.5 sm:py-0.5 sm:px-2 h-8 sm:h-7"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCat(null)}
                              className="btn-secondary text-xs sm:text-[11px] py-1 px-2.5 sm:py-0.5 sm:px-2 h-8 sm:h-7"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 truncate">
                            <CategoryIconButton target={{ category: c.category, subcategory: "" }} onOpen={setIconTarget} />
                            <button
                              type="button"
                              onClick={() => toggleCatExpand(c.category)}
                              className="flex items-center gap-1.5 truncate group cursor-pointer text-left"
                              title={isExpanded ? "Collapse subcategories" : "Expand subcategories"}
                            >
                              <span
                                className={`inline-flex items-center rounded px-3 py-1.5 sm:px-2 sm:py-0.5 text-sm sm:text-xs font-semibold truncate ${style}`}
                              >
                                {formatCategory(c.category)}
                              </span>
                              <span className="text-xs sm:text-[10px] text-muted shrink-0">
                                ({c.subcategories.length})
                              </span>
                              <span className="text-muted group-hover:text-ink transition-transform">
                                <IconChevronDown
                                  width={14}
                                  height={14}
                                  className={`transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`}
                                />
                              </span>
                            </button>
                          </div>
                        )}
                      </div>

                      {!isEditing && (
                        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 text-xs text-muted">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCat(c.category);
                              setEditCatName(c.category);
                            }}
                            className="p-1.5 sm:p-0 hover:text-ink transition-colors cursor-pointer text-xs sm:text-[11px] font-medium"
                          >
                            Rename
                          </button>
                          <span>•</span>
                          <button
                            type="button"
                            onClick={() => setCatToDelete(c.category)}
                            className="p-1.5 sm:p-0 hover:text-danger text-danger/80 transition-colors cursor-pointer text-xs sm:text-[11px] font-medium"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Subcategories list - auto collapsed by default */}
                    {isExpanded && (
                      <div className="mt-2.5 pt-2 border-t border-line-soft flex flex-wrap items-center gap-2 sm:gap-1.5 animate-fade">
                        {c.subcategories.map((sub) => {
                          const isEditingSub =
                            editingSubcat?.category === c.category && editingSubcat?.oldSub === sub;
                          const isJustAdded =
                            justAddedSubcat?.category.toLowerCase() === c.category.toLowerCase() &&
                            justAddedSubcat?.sub.toLowerCase() === sub.toLowerCase();

                          return (
                            <div
                              key={sub}
                              className={`inline-flex items-center rounded-md border py-1.5 px-2.5 sm:py-0.5 sm:px-1.5 text-xs sm:text-[11px] transition-all duration-300 ${
                                isJustAdded
                                  ? "border-accent bg-accent-soft text-accent ring-2 ring-accent/50 scale-105 font-semibold shadow-sm"
                                  : "border-line bg-card"
                              }`}
                            >
                              {isEditingSub ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editSubcatName}
                                    onChange={(e) => setEditSubcatName(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") handleRenameSubcategory(c.category, sub);
                                      if (e.key === "Escape") setEditingSubcat(null);
                                    }}
                                    className="input py-0.5 px-1.5 text-xs sm:text-[11px] h-7 sm:h-5 w-28 sm:w-24"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleRenameSubcategory(c.category, sub)}
                                    disabled={busy}
                                    className="text-xs sm:text-[10px] font-semibold text-accent hover:underline p-1"
                                  >
                                    ✓
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingSubcat(null)}
                                    className="text-xs sm:text-[10px] text-muted hover:text-ink p-1"
                                  >
                                    ✕
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <CategoryIconButton target={{ category: c.category, subcategory: sub }} onOpen={setIconTarget} />
                                  <span className="font-medium text-ink truncate max-w-[120px] sm:max-w-[100px]">{sub}</span>
                                  <div className="ml-2 sm:ml-1.5 flex items-center gap-1 text-muted">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingSubcat({ category: c.category, oldSub: sub });
                                        setEditSubcatName(sub);
                                      }}
                                      className="p-1 sm:p-0 hover:text-ink transition-colors cursor-pointer text-xs sm:text-[9px]"
                                      title="Rename"
                                    >
                                      ✎
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSubcatToDelete({ category: c.category, sub })
                                      }
                                      className="p-1 sm:p-0 hover:text-danger transition-colors cursor-pointer text-xs sm:text-[9px]"
                                      title="Delete"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}

                        {/* Add Subcategory Inline Input */}
                        {(!isPro && c.subcategories.length >= FREE_SUBCATEGORY_LIMIT) ? (
                          <span className="text-xs sm:text-[10px] text-muted italic">Max {FREE_SUBCATEGORY_LIMIT} reached</span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="text"
                              placeholder="+ Subcategory"
                              value={newSubcatNames[c.category] || ""}
                              disabled={busy}
                              onChange={(e) =>
                                setNewSubcatNames((prev) => ({
                                  ...prev,
                                  [c.category]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !busy) {
                                  e.preventDefault();
                                  handleAddSubcategory(c.category);
                                }
                              }}
                              className="input py-1 px-2 sm:py-0.5 sm:px-1.5 text-xs sm:text-[11px] h-7 sm:h-6 w-28 sm:w-24 bg-card/60 focus:bg-card"
                            />
                            {(newSubcatNames[c.category] || "").trim() && (
                              <button
                                type="button"
                                onClick={() => handleAddSubcategory(c.category)}
                                disabled={busy}
                                className="btn-primary py-1 px-2 sm:py-0 sm:px-1.5 text-xs sm:text-[10px] h-7 sm:h-6"
                              >
                                {busy ? "…" : "Add"}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {iconTarget ? <CategoryIconDialog target={iconTarget} onClose={() => setIconTarget(null)} /> : null}

      <ConfirmDialog
        open={Boolean(catToDelete)}
        title={`Delete category "${formatCategory(catToDelete)}"?`}
        message={`Are you sure you want to delete this category? Any items or wishlist entries currently assigned to "${formatCategory(catToDelete)}" will be reassigned to "Misc".`}
        confirmLabel="Delete Category"
        busy={busy}
        onConfirm={handleConfirmDeleteCategory}
        onCancel={() => setCatToDelete(null)}
      />

      <ConfirmDialog
        open={Boolean(subcatToDelete)}
        title={`Delete subcategory "${subcatToDelete?.sub}"?`}
        message={`Are you sure you want to delete "${subcatToDelete?.sub}" from ${formatCategory(subcatToDelete?.category)}? Items using this subcategory will have their subcategory cleared.`}
        confirmLabel="Delete Subcategory"
        busy={busy}
        onConfirm={handleConfirmDeleteSubcategory}
        onCancel={() => setSubcatToDelete(null)}
      />
    </>
  );
}
