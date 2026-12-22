"use client";

import type { Item } from "@/lib/db";
import { BulkActionBar } from "@/components/BulkActionBar";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { IconFlame, IconTag, IconTrash } from "@/components/icons";

export function ItemsDialogs({
  selectedCount,
  onClearSelection,
  bulkBusy,
  onBulkAction,
  deletingItem,
  setDeletingItem,
  deleteBusy,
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
  bulkBusy: boolean;
  onBulkAction: (action: "purgatory" | "delete" | "category", extra?: Record<string, unknown>) => void;
  deletingItem: Item | null;
  setDeletingItem: (item: Item | null) => void;
  deleteBusy: boolean;
  onDeleteItem: (id: number) => void;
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
    <BulkActionBar selectedCount={selectedCount} onClear={onClearSelection}>
      <button type="button" onClick={() => setConfirmBulkPurgatory(true)} disabled={bulkBusy}
        className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 text-clay hover:bg-clay-soft whitespace-nowrap"
        title="Move selected items to Purgatory">
        <IconFlame width={14} height={14} className="shrink-0" />
        <span>Purgatory</span>
      </button>

      <button type="button" onClick={() => setShowBulkCategoryModal(true)} disabled={bulkBusy}
        className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap"
        title="Change category for selected items">
        <IconTag width={14} height={14} className="shrink-0" />
        <span>Category</span>
      </button>

      <button type="button" onClick={() => setConfirmBulkDelete(true)} disabled={bulkBusy}
        className="btn-danger text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap"
        title="Delete selected items permanently">
        <IconTrash width={14} height={14} className="shrink-0" />
        <span>Delete</span>
      </button>
    </BulkActionBar>

    {/* Confirm Bulk Delete Dialog */}
    <ConfirmDialog
      open={confirmBulkDelete}
      title={`Delete ${selectedCount} item${selectedCount === 1 ? "" : "s"} permanently?`}
      message={<>Are you sure you want to permanently delete <strong>{selectedCount}</strong> selected item{selectedCount === 1 ? "" : "s"}? Their photos and histories will be permanently removed.</>}
      confirmLabel="Delete selected" busy={bulkBusy}
      onConfirm={() => onBulkAction("delete")} onCancel={() => setConfirmBulkDelete(false)}
    />

    {/* Confirm Bulk Purgatory Dialog */}
    <ConfirmDialog
      open={confirmBulkPurgatory}
      title={`Move ${selectedCount} item${selectedCount === 1 ? "" : "s"} to Purgatory?`}
      message={<>Move <strong>{selectedCount}</strong> selected item{selectedCount === 1 ? "" : "s"} to Purgatory? They will be removed from active inventory to test living without them.</>}
      confirmLabel="Move to Purgatory" busy={bulkBusy}
      onConfirm={() => onBulkAction("purgatory")} onCancel={() => setConfirmBulkPurgatory(false)}
    />

    {/* Delete One Item Dialog */}
    <ConfirmDialog
      open={deletingItem !== null}
      title={`Delete “${deletingItem?.name ?? "item"}” permanently?`}
      message={<>Are you sure you want to permanently delete <strong>{deletingItem?.name}</strong>? Its photo and history will be permanently removed.</>}
      confirmLabel="Delete permanently" busy={deleteBusy}
      onConfirm={() => deletingItem && onDeleteItem(deletingItem.id)}
      onCancel={() => setDeletingItem(null)}
    />

    {/* Bulk Category Change Modal */}
    <BulkCategoryModal
      open={showBulkCategoryModal} count={selectedCount} categories={categoryChoices} busy={bulkBusy}
      onApply={(value) => onBulkAction("category", { category: value })}
      onCancel={() => setShowBulkCategoryModal(false)}
    />
    </>
  );
}
