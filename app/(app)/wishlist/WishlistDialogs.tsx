"use client";

import { BulkActionBar } from "@/components/BulkActionBar";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { IconCash, IconCheck, IconTag, IconTrash } from "@/components/icons";

export function WishlistDialogs({
  selectedCount,
  onClearSelection,
  bulkBusy,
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
  bulkBusy: boolean;
  onBulkAction: (action: "skip" | "remove" | "convert" | "category", extra?: Record<string, unknown>) => void;
  confirmBulkRemoval: "skip" | "remove" | null;
  setConfirmBulkRemoval: (action: "skip" | "remove" | null) => void;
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
      <button type="button" onClick={() => setConfirmBulkConvert(true)} disabled={bulkBusy} className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 text-accent hover:bg-accent-soft whitespace-nowrap" title="Mark selected items as bought and move to inventory">
        <IconCheck width={14} height={14} className="shrink-0" />
        <span>Bought</span>
      </button>
      <button type="button" onClick={() => setShowBulkCategoryModal(true)} disabled={bulkBusy} className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap" title="Change category for selected items">
        <IconTag width={14} height={14} className="shrink-0" />
        <span>Category</span>
      </button>
      <button type="button" onClick={() => setConfirmBulkRemoval("skip")} disabled={bulkBusy} className="btn-secondary text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap" title="Skip selected items: counts as money not spent">
        <IconCash width={14} height={14} className="shrink-0" />
        <span>Skip</span>
      </button>
      <button type="button" onClick={() => setConfirmBulkRemoval("remove")} disabled={bulkBusy} className="btn-danger text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap" title="Remove selected items without counting them">
        <IconTrash width={14} height={14} className="shrink-0" />
        <span>Remove</span>
      </button>
    </BulkActionBar>

    <ConfirmDialog
      open={confirmBulkRemoval !== null}
      title={`${confirmBulkRemoval === "remove" ? "Remove" : "Skip"} ${selectedCount} wishlist item${selectedCount === 1 ? "" : "s"}?`}
      message={confirmBulkRemoval === "remove" ? "For typos and duplicates. Not counted." : "Counts as money not spent."}
      confirmLabel={confirmBulkRemoval === "remove" ? "Remove selected" : "Skip selected"}
      busy={bulkBusy}
      onConfirm={() => confirmBulkRemoval && onBulkAction(confirmBulkRemoval)}
      onCancel={() => setConfirmBulkRemoval(null)}
    />

    <ConfirmDialog
      open={confirmBulkConvert}
      title={`Mark ${selectedCount} item${selectedCount === 1 ? "" : "s"} as bought?`}
      message={<>Move <strong>{selectedCount}</strong> selected item{selectedCount === 1 ? "" : "s"} from your wishlist into your owned inventory?</>}
      confirmLabel="Move to inventory"
      busy={bulkBusy}
      onConfirm={() => onBulkAction("convert")}
      onCancel={() => setConfirmBulkConvert(false)}
    />

    <BulkCategoryModal
      open={showBulkCategoryModal}
      count={selectedCount}
      categories={["misc", ...categoryNames.filter((c) => c !== "misc")]}
      busy={bulkBusy}
      onApply={(category) => onBulkAction("category", { category })}
      onCancel={() => setShowBulkCategoryModal(false)}
    />
    </>
  );
}
