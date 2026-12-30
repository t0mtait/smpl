"use client";

import { BulkActionBar } from "@/components/BulkActionBar";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { IconCheck, IconTag, IconTrash } from "@/components/icons";

export function WishlistDialogs({
  selectedCount,
  onClearSelection,
  onBulkAction,
  confirmBulkRemoval,
  setConfirmBulkRemoval,
  confirmBulkConvert,
  setConfirmBulkConvert,
  showBulkCategoryModal,
  setShowBulkCategoryModal,
  categoryNames,
}: {
  selectedCount: number;
  onClearSelection: () => void;
  onBulkAction: (action: "remove" | "convert" | "category", category?: string) => void;
  confirmBulkRemoval: boolean;
  setConfirmBulkRemoval: (open: boolean) => void;
  confirmBulkConvert: boolean;
  setConfirmBulkConvert: (open: boolean) => void;
  showBulkCategoryModal: boolean;
  setShowBulkCategoryModal: (open: boolean) => void;
  categoryNames: string[];
}) {
  return (
    <>
    {/* ---------------- Floating Bulk Action Bar ---------------- */}
    <BulkActionBar selectedCount={selectedCount} onClear={onClearSelection}>
      <button type="button" onClick={() => setConfirmBulkConvert(true)} className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 text-accent hover:bg-accent-soft whitespace-nowrap" title="Add selected items to inventory">
        <IconCheck width={14} height={14} className="shrink-0" />
        <span>Add to inventory</span>
      </button>
      <button type="button" onClick={() => setShowBulkCategoryModal(true)} className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap" title="Change category for selected items">
        <IconTag width={14} height={14} className="shrink-0" />
        <span>Category</span>
      </button>
      <button type="button" onClick={() => setConfirmBulkRemoval(true)} className="btn-danger text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap" title="Remove selected items from the wishlist">
        <IconTrash width={14} height={14} className="shrink-0" />
        <span>Remove</span>
      </button>
    </BulkActionBar>

    <ConfirmDialog
      open={confirmBulkRemoval}
      title={`Remove ${selectedCount} wishlist item${selectedCount === 1 ? "" : "s"}?`}
      confirmLabel="Remove selected"
      onConfirm={() => onBulkAction("remove")}
      onCancel={() => setConfirmBulkRemoval(false)}
    />

    <ConfirmDialog
      open={confirmBulkConvert}
      title={`Add ${selectedCount} item${selectedCount === 1 ? "" : "s"} to inventory?`}
      message={<>Move <strong>{selectedCount}</strong> selected item{selectedCount === 1 ? "" : "s"} from your wishlist into your owned inventory?</>}
      confirmLabel="Add to inventory"
      onConfirm={() => onBulkAction("convert")}
      onCancel={() => setConfirmBulkConvert(false)}
    />

    <BulkCategoryModal
      open={showBulkCategoryModal}
      count={selectedCount}
      categories={["misc", ...categoryNames.filter((c) => c !== "misc")]}
      onApply={(category) => onBulkAction("category", category)}
      onCancel={() => setShowBulkCategoryModal(false)}
    />
    </>
  );
}
