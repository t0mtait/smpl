"use client";

import type { Item } from "@/lib/db";
import { BulkActionBar } from "@/components/BulkActionBar";
import { SOLID } from "@/components/phone";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { BulkCategoryModal } from "@/components/table/BulkCategoryModal";
import { IconCheck, IconTag, IconTrash, IconUndo } from "@/components/icons";

const BULK_BTN = "text-xs py-1.5 px-2.5 sm:px-3 flex items-center gap-1.5 whitespace-nowrap";

export function PurgatoryDialogs({
  selectedCount,
  onClearSelection,
  onSelectAll,
  onBulkAction,
  deletingItem,
  setDeletingItem,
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
  /** Left out when every row on the page is selected. */
  onSelectAll?: () => void;
  onBulkAction: (action: "restore" | "offload" | "delete" | "category", category?: string) => void;
  deletingItem: Item | null;
  setDeletingItem: (item: Item | null) => void;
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
    { key: "restore", label: "Restore", title: "Restore selected items to inventory", Icon: IconUndo, tone: SOLID.accent, run: () => onBulkAction("restore") },
    { key: "offload", label: "Offload", title: "Offload selected items", Icon: IconCheck, tone: `text-clay hover:bg-clay-soft ${SOLID.clay}`, run: () => setConfirmBulkOffload(true) },
    { key: "category", label: "Category", title: "Change category for selected items", Icon: IconTag, tone: "", run: () => setShowBulkCategoryModal(true) },
    { key: "delete", label: "Delete", title: "Delete selected items", Icon: IconTrash, tone: SOLID.danger, run: () => setConfirmBulkDelete(true) },
  ];

  return (
    <>
    <ConfirmDialog
      open={Boolean(deletingItem)}
      title="Delete item?"
      message={
        deletingItem ? (
          <>
            Are you sure you want to delete <strong className="text-ink">{deletingItem.name}</strong>? It will be removed as if it was made by mistake, and won&apos;t count as offloaded or kept. You can restore it from Account for 30 days.
          </>
        ) : ""
      }
      confirmLabel="Delete"
      onConfirm={() => {
        if (deletingItem) onDeleteItem(deletingItem);
      }}
      onCancel={() => setDeletingItem(null)}
    />

    <BulkActionBar selectedCount={selectedCount} onClear={onClearSelection} onSelectAll={onSelectAll}>
      {bulkActions.map(({ key, label, title, Icon, tone, run }) => (
        <button
          key={key}
          type="button"
          onClick={run}
          title={title}
          className={`${key === "delete" ? "btn-danger" : "btn-secondary"} ${BULK_BTN} ${tone}`}
        >
          <Icon width={14} height={14} className="shrink-0 max-sm:hidden" />
          <span>{label}</span>
        </button>
      ))}
    </BulkActionBar>

    <ConfirmDialog
      open={confirmBulkDelete}
      title={`Delete ${selectedCount} item${selectedCount === 1 ? "" : "s"}?`}
      message={
        <>
          Are you sure you want to delete <strong>{selectedCount}</strong> selected item
          {selectedCount === 1 ? "" : "s"}? You can restore them from Account for 30 days.
        </>
      }
      confirmLabel="Delete selected"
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
      onConfirm={() => onBulkAction("offload")}
      onCancel={() => setConfirmBulkOffload(false)}
    />

    <BulkCategoryModal
      open={showBulkCategoryModal}
      count={selectedCount}
      categories={categoryChoices}
      onApply={(category) => onBulkAction("category", category)}
      onCancel={() => setShowBulkCategoryModal(false)}
    />
    </>
  );
}
