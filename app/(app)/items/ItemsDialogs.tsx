"use client";

import type { Item } from "@/lib/db";
import { BulkActionBar } from "@/components/BulkActionBar";
import { SOLID } from "@/components/phone";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { IconFlame, IconTag, IconTrash } from "@/components/icons";

export function ItemsDialogs({
  selectedCount,
  onClearSelection,
  onSelectAll,
  onBulkAction,
  deletingItem,
  setDeletingItem,
  onDeleteItem,
  confirmBulkDelete,
  setConfirmBulkDelete,
  confirmBulkPurgatory,
  setConfirmBulkPurgatory,
  showBulkCategoryModal,
  setShowBulkCategoryModal,
  categoryChoices,
}: {
  selectedCount: number;
  onClearSelection: () => void;
  /** Left out when every row on the page is selected. */
  onSelectAll?: () => void;
  onBulkAction: (action: "purgatory" | "delete" | "category", category?: string) => void;
  deletingItem: Item | null;
  setDeletingItem: (item: Item | null) => void;
  onDeleteItem: (item: Item) => void;
  confirmBulkDelete: boolean;
  setConfirmBulkDelete: (open: boolean) => void;
  confirmBulkPurgatory: boolean;
  setConfirmBulkPurgatory: (open: boolean) => void;
  showBulkCategoryModal: boolean;
  setShowBulkCategoryModal: (open: boolean) => void;
  categoryChoices: string[];
}) {
  return (
    <>
    {/* ---------------- Floating Bulk Action Bar ---------------- */}
    <BulkActionBar selectedCount={selectedCount} onClear={onClearSelection} onSelectAll={onSelectAll}>
      <button type="button" onClick={() => setConfirmBulkPurgatory(true)}
        className={`btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 text-clay hover:bg-clay-soft whitespace-nowrap ${SOLID.clay}`}
        title="Move selected items to Purgatory">
        <IconFlame width={14} height={14} className="shrink-0" />
        <span>Purgatory</span>
      </button>

      <button type="button" onClick={() => setShowBulkCategoryModal(true)}
        className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap"
        title="Change category for selected items">
        <IconTag width={14} height={14} className="shrink-0 max-sm:hidden" />
        <span>Category</span>
      </button>

      <button type="button" onClick={() => setConfirmBulkDelete(true)}
        className={`btn-danger text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap ${SOLID.danger}`}
        title="Delete selected items">
        <IconTrash width={14} height={14} className="shrink-0" />
        <span>Delete</span>
      </button>
    </BulkActionBar>

    {/* Confirm Bulk Delete Dialog */}
    <ConfirmDialog
      open={confirmBulkDelete}
      title={`Delete ${selectedCount} item${selectedCount === 1 ? "" : "s"}?`}
      message={<>Are you sure you want to delete <strong>{selectedCount}</strong> selected item{selectedCount === 1 ? "" : "s"}? You can restore them from Account for 30 days.</>}
      confirmLabel="Delete selected"
      onConfirm={() => onBulkAction("delete")} onCancel={() => setConfirmBulkDelete(false)}
    />

    {/* Confirm Bulk Purgatory Dialog */}
    <ConfirmDialog
      open={confirmBulkPurgatory}
      title={`Move ${selectedCount} item${selectedCount === 1 ? "" : "s"} to Purgatory?`}
      message={<>Move <strong>{selectedCount}</strong> selected item{selectedCount === 1 ? "" : "s"} to Purgatory? They will be removed from active inventory to test living without them.</>}
      confirmLabel="Move to Purgatory"
      onConfirm={() => onBulkAction("purgatory")} onCancel={() => setConfirmBulkPurgatory(false)}
    />

    {/* Delete One Item Dialog */}
    <ConfirmDialog
      open={deletingItem !== null}
      title={`Delete “${deletingItem?.name ?? "item"}”?`}
      message={<>Are you sure you want to delete <strong>{deletingItem?.name}</strong>? You can restore it from Account for 30 days.</>}
      confirmLabel="Delete"
      onConfirm={() => deletingItem && onDeleteItem(deletingItem)}
      onCancel={() => setDeletingItem(null)}
    />

    {/* Bulk Category Change Modal */}
    <BulkCategoryModal
      open={showBulkCategoryModal} count={selectedCount} categories={categoryChoices}
      onApply={(value) => onBulkAction("category", value)}
      onCancel={() => setShowBulkCategoryModal(false)}
    />
    </>
  );
}
