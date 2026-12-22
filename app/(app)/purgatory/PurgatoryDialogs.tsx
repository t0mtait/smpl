"use client";

import type { Item } from "@/lib/db";
import { BulkActionBar } from "@/components/BulkActionBar";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { IconCheck, IconTag, IconTrash, IconUndo } from "@/components/icons";

const BULK_BTN = "text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap";

export function PurgatoryDialogs({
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
  confirmBulkOffload,
  setConfirmBulkOffload,
  showBulkCategoryModal,
  setShowBulkCategoryModal,
  categoryChoices,
  currencySymbol,
}: {
  selectedCount: number;
  onClearSelection: () => void;
  bulkBusy: boolean;
  onBulkAction: (action: "restore" | "offload" | "delete" | "category", extra?: Record<string, unknown>) => void;
  deletingItem: Item | null;
  setDeletingItem: (item: Item | null) => void;
  deleteBusy: boolean;
  onDeleteItem: (item: Item) => void;
  confirmBulkDelete: boolean;
  setConfirmBulkDelete: (open: boolean) => void;
  confirmBulkOffload: boolean;
  setConfirmBulkOffload: (open: boolean) => void;
  showBulkCategoryModal: boolean;
  setShowBulkCategoryModal: (open: boolean) => void;
  categoryChoices: string[];
  currencySymbol: string;
}) {
  const bulkActions = [
    { key: "restore", label: "Restore", title: "Restore selected items to inventory", Icon: IconUndo, tone: "", run: () => onBulkAction("restore") },
    { key: "offload", label: "Offload", title: "Offload selected items", Icon: IconCheck, tone: "text-clay hover:bg-clay-soft", run: () => setConfirmBulkOffload(true) },
    { key: "category", label: "Category", title: "Change category for selected items", Icon: IconTag, tone: "", run: () => setShowBulkCategoryModal(true) },
    { key: "delete", label: "Delete", title: "Delete selected items permanently", Icon: IconTrash, tone: "", run: () => setConfirmBulkDelete(true) },
  ];

  return (
    <>
    <ConfirmDialog
      open={Boolean(deletingItem)}
      title="Delete item permanently?"
      message={
        deletingItem ? (
          <>
            Are you sure you want to delete <strong className="text-ink">{deletingItem.name}</strong>? It will be completely removed as if it was made by mistake, and won&apos;t count as offloaded or kept.
          </>
        ) : ""
      }
      confirmLabel="Delete permanently"
      busy={deleteBusy}
      onConfirm={() => {
        if (deletingItem) onDeleteItem(deletingItem);
      }}
      onCancel={() => setDeletingItem(null)}
    />

    <BulkActionBar selectedCount={selectedCount} onClear={onClearSelection}>
      {bulkActions.map(({ key, label, title, Icon, tone, run }) => (
        <button
          key={key}
          type="button"
          onClick={run}
          disabled={bulkBusy}
          title={title}
          className={`${key === "delete" ? "btn-danger" : "btn-secondary"} ${BULK_BTN} ${tone}`}
        >
          <Icon width={14} height={14} className="shrink-0" />
          <span>{label}</span>
        </button>
      ))}
    </BulkActionBar>

    <ConfirmDialog
      open={confirmBulkDelete}
      title={`Delete ${selectedCount} item${selectedCount === 1 ? "" : "s"} permanently?`}
      message={
        <>
          Are you sure you want to permanently delete <strong>{selectedCount}</strong> selected item
          {selectedCount === 1 ? "" : "s"}? Their photos and histories will be permanently removed.
        </>
      }
      confirmLabel="Delete selected"
      busy={bulkBusy}
      onConfirm={() => onBulkAction("delete")}
      onCancel={() => setConfirmBulkDelete(false)}
    />

    <ConfirmDialog
      open={confirmBulkOffload}
      title={`Offload ${selectedCount} item${selectedCount === 1 ? "" : "s"}?`}
      message={
        <>
          Mark <strong>{selectedCount}</strong> selected item{selectedCount === 1 ? "" : "s"} as offloaded with {currencySymbol}0 return?
        </>
      }
      confirmLabel="Offload selected"
      busy={bulkBusy}
      onConfirm={() => onBulkAction("offload")}
      onCancel={() => setConfirmBulkOffload(false)}
    />

    <BulkCategoryModal
      open={showBulkCategoryModal}
      count={selectedCount}
      categories={categoryChoices}
      busy={bulkBusy}
      onApply={(category) => onBulkAction("category", { category })}
      onCancel={() => setShowBulkCategoryModal(false)}
    />
    </>
  );
}
