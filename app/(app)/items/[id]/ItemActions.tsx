"use client";

import { useDeleteUndo } from "@/components/useDeleteUndo";
import { useTimezone } from "@/components/TimezoneProvider";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Disposition, Item } from "@/lib/db";
import { getCurrencySymbol, STATUS_LABELS, STATUS_STYLES } from "@/lib/format";
import { isOffloadedItem } from "@/lib/domain";
import { StatusTag } from "@/components/ui";
import { SOLID } from "@/components/phone";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useUndoToast } from "@/components/UndoToast";
import { handleFormQuickSave } from "@/lib/keyboard";
import { todayIn } from "@/lib/dates";
import {
  IconArchive,
  IconCash,
  IconFlame,
  IconHeart,
  IconRecycle,
  IconTrash,
  IconUndo,
} from "@/components/icons";

const CHANNELS = ["eBay", "Facebook Marketplace", "Craigslist", "Poshmark", "OfferUp", "Buy Nothing", "Other"];

const OUTCOMES: { value: Disposition; label: string; icon: React.ReactNode }[] = [
  { value: "sold", label: "Sold", icon: <IconCash width={15} height={15} /> },
  { value: "donated", label: "Donated", icon: <IconHeart width={15} height={15} /> },
  { value: "disposed", label: "Disposed", icon: <IconRecycle width={15} height={15} /> },
  // "Closed" is for things that simply left without a recorded outcome.
  { value: "closed", label: "Closed", icon: <IconArchive width={15} height={15} /> },
];

export default function ItemActions({ item }: { item: Item }) {
  const tz = useTimezone();
  const currencySymbol = getCurrencySymbol();
  const router = useRouter();
  const { showUndoToast } = useUndoToast();
  const offerDeleteUndo = useDeleteUndo();
  const [open, setOpen] = useState(false);
  const [disposition, setDisposition] = useState<Disposition>("sold");
  const [amount, setAmount] = useState(item.currentValue === null ? "" : String(item.currentValue));
  const [channel, setChannel] = useState("");
  const [notes, setNotes] = useState("");
  const [disposedAt, setDisposedAt] = useState(() => todayIn(tz));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isPurgatory = item.status === "purgatory";
  const isOffloaded = isOffloadedItem(item);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/items/${item.id}/dispose`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disposition,
          disposedAt,
          // An empty amount means "never recorded" — never $0.
          amount: amount.trim() === "" ? null : Number(amount),
          channel,
          notes,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Could not record disposal");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/items/${item.id}`, { method: "PUT" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Could not restore this item.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error while restoring.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/items/${item.id}`, { method: "DELETE" });
      if (res.ok || res.status === 404) {
        if (res.ok) offerDeleteUndo([item.id], item.name);
        // Refresh first, so the next page is not an old copy.
        router.refresh();
        router.push("/items");
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Failed to delete item.");
      }
    } catch {
      setError("Network error while deleting item.");
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  const moveToPurgatory = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/items/${item.id}/purgatory`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Could not move this item to Purgatory.");
        return;
      }
      router.refresh();
      showUndoToast({
        message: `Moved "${item.name}" to Purgatory`,
        onUndo: async () => {
          await fetch(`/api/items/${item.id}/purgatory`, { method: "DELETE" });
          router.refresh();
        },
      });
    } catch {
      setError("Network error while moving to Purgatory.");
    } finally {
      setBusy(false);
    }
  };

  const deleteDialog = (
    <ConfirmDialog
      open={confirmDelete}
      title="Delete item?"
      message={
        <>
          Are you sure you want to delete <strong className="text-ink">{item.name}</strong>
          {isOffloaded || isPurgatory
            ? " and all of its recorded history? It won't count in your stats."
            : " and all of its recorded history?"}{" "}
          You can restore it from Account for 30 days.
        </>
      }
      confirmLabel="Delete"
      busy={busy}
      onConfirm={remove}
      onCancel={() => setConfirmDelete(false)}
    />
  );

  const errorBanner = error ? (
    <div className="rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger">
      {error}
    </div>
  ) : null;

  const offloadForm = open ? (
    <form onSubmit={submit} onKeyDown={handleFormQuickSave} className="space-y-5 p-6">
      <div>
        <span className="label">Outcome</span>
        <div className="flex flex-wrap gap-2">
          {OUTCOMES.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => setDisposition(o.value)}
              aria-pressed={disposition === o.value}
              className={`btn border ${
                disposition === o.value
                  ? "border-brand bg-brand text-brand-fg"
                  : "border-line bg-card text-ink-soft hover:border-line-strong"
              }`}
            >
              {o.icon}
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="amount">
            Amount ({currencySymbol})
            {disposition === "sold" ? (
              <span className="ml-1 font-normal text-muted">optional</span>
            ) : null}
          </label>
          <input
            id="amount"
            type="number"
            min="0"
            step="0.01"
            className="input"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            disabled={disposition !== "sold"}
          />
        </div>
        <div>
          <label className="label" htmlFor="disposedAt">
            Date
          </label>
          <input
            id="disposedAt"
            type="date"
            className="input"
            value={disposedAt}
            onChange={(e) => setDisposedAt(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="channel">
            Where
          </label>
          <select
            id="channel"
            className="input"
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            disabled={disposition !== "sold"}
          >
            <option value="">—</option>
            {CHANNELS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-3">
          <label className="label" htmlFor="notes">
            Notes
          </label>
          <input
            id="notes"
            className="input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="who bought it, where it went…"
          />
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="submit"
          className="btn-moss"
          disabled={busy}
          title="Record outcome (⌘+Enter / Ctrl+Enter)"
        >
          {busy ? "Saving…" : "Record it"}
          <kbd className="ml-1.5 hidden sm:inline-flex items-center rounded border border-accent-fg/25 bg-accent-fg/10 px-1 py-0.5 text-[10px] font-sans opacity-90">
            ⌘↵
          </kbd>
        </button>
        <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  ) : null;

  if (isPurgatory) {
    return (
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-clay-soft text-clay">
                <IconFlame width={15} height={15} />
              </span>
              <StatusTag status={{ label: "Purgatory", style: STATUS_STYLES.purgatory }} />
            </div>
            <p className="mt-2 text-[13px] text-muted">
              Staged in Purgatory to get rid of. Restore it, record how it left, or delete it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>button]:flex-auto">
            <button className={`btn-secondary ${SOLID.accent}`} onClick={restore} disabled={busy}>
              <IconUndo width={15} height={15} />
              Restore to inventory
            </button>
            {!open ? (
              <button className="btn-clay" onClick={() => setOpen(true)} disabled={busy}>
                <IconFlame width={15} height={15} />
                Offload
              </button>
            ) : null}
            <button className={`btn-danger ${SOLID.danger}`} onClick={() => setConfirmDelete(true)} disabled={busy}>
              <IconTrash width={15} height={15} />
              Delete
            </button>
          </div>
        </div>
        {error ? <div className="px-6 pb-4">{errorBanner}</div> : null}
        {offloadForm}
        {deleteDialog}
      </section>
    );
  }

  if (item.status !== "owned") {
    return (
      <section className="card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <StatusTag status={{ label: STATUS_LABELS[item.status] ?? item.status, style: STATUS_STYLES[item.status] }} />
            <p className="mt-2 text-[13px] text-muted">
              Restoring returns this item to “owned”. You can also delete it if it was added or offloaded by mistake.
            </p>
          </div>
          <div className="flex items-center gap-2 max-sm:w-full max-sm:flex-wrap max-sm:[&>button]:flex-auto">
            <button className={`btn-secondary ${SOLID.accent}`} onClick={restore} disabled={busy}>
              <IconUndo width={15} height={15} />
              Put back in my inventory
            </button>
            <button className={`btn-danger ${SOLID.danger}`} onClick={() => setConfirmDelete(true)} disabled={busy}>
              <IconTrash width={15} height={15} />
              Delete
            </button>
          </div>
        </div>
        {error ? <div className="mt-4">{errorBanner}</div> : null}
        {deleteDialog}
      </section>
    );
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-6">
        <h2 className="display text-lg">Offload or Stage</h2>
        <div className="flex items-center gap-2 max-sm:w-full max-sm:flex-wrap max-sm:[&>button]:flex-auto max-sm:[&>button]:px-2">
          <button className={`btn-secondary ${SOLID.clay}`} onClick={moveToPurgatory} disabled={busy}>
            <IconFlame width={15} height={15} />
            Move to Purgatory
          </button>
          {!open ? (
            <button className="btn-clay" onClick={() => setOpen(true)}>
              <IconRecycle width={15} height={15} />
              Offload now
            </button>
          ) : null}
        </div>
      </div>

      {error ? <div className="px-6 pt-4">{errorBanner}</div> : null}
      {offloadForm}

      <div className="flex items-center justify-end gap-3 border-t border-line px-4 py-4 max-sm:[&>button]:flex-1 sm:px-6">
        <button className={`btn-danger ${SOLID.danger}`} onClick={() => setConfirmDelete(true)} disabled={busy}>
          <IconTrash width={15} height={15} />
          Delete
        </button>
      </div>

      {deleteDialog}
    </section>
  );
}
