"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ListPhoto } from "@/components/CategoryIcons";
import { ItemName } from "@/components/ui";
import { IconCheck } from "@/components/icons";
import { isRepeatClick } from "@/components/table/isRepeatClick";

/* The parts of the iPhone app that only phones show (below `sm`). */

/** Makes a button solid on phones, as the app's action buttons are. */
export const SOLID = {
  accent: "max-sm:border-transparent max-sm:bg-accent max-sm:text-brand-fg max-sm:hover:bg-accent",
  clay: "max-sm:border-transparent max-sm:bg-clay max-sm:text-brand-fg max-sm:hover:bg-clay",
  danger: "max-sm:border-transparent max-sm:bg-danger max-sm:text-brand-fg max-sm:hover:bg-danger",
};

export const HEADER_ACTIONS_ID = "header-actions";

/** Puts a page's own buttons at the right of the phone header. */
export function HeaderActions({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(HEADER_ACTIONS_ID)), []);
  return slot ? createPortal(children, slot) : null;
}

/** A header button: a bare icon with room around it to tap. */
export const HEADER_ICON = "flex h-11 w-11 items-center justify-center rounded-lg text-ink";

const HOLD_MS = 400;
const HOLD_SLOP = 10;

/** Calls `onHold` when a row is held, and drops the click that ends the hold. */
function useHold(onHold: () => void) {
  const timer = useRef<number | undefined>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      stop();
      held.current = false;
      if (e.button !== 0) return;
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = window.setTimeout(() => {
        held.current = true;
        navigator.vibrate?.(10);
        onHold();
      }, HOLD_MS);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > HOLD_SLOP) stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    onKeyDownCapture: () => {
      held.current = false;
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!held.current) return;
      held.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
    // Android opens its own menu on a hold.
    onContextMenu: (e: React.MouseEvent) => {
      if (held.current) e.preventDefault();
    },
  };
}

/**
 * A list row that opens on a tap. Holding it selects it; from then on, a tap
 * selects or deselects, until nothing is selected. The checkbox is always there
 * for keyboards and screen readers, and shows while rows are selected.
 */
export function PhoneRow({
  name,
  item,
  selected,
  selecting,
  onToggle,
  onOpen,
  aside,
  actions,
  children,
}: {
  name: string;
  /** For the photo, or the icon in its place. */
  item: { photoPath?: string | null; category?: string | null; subcategory?: string | null };
  selected: boolean;
  selecting: boolean;
  onToggle: () => void;
  onOpen: () => void;
  /** The right-hand column: money, a ring. */
  aside?: ReactNode;
  /** `RowButton`s under the row, hidden while selecting. */
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const hold = useHold(onToggle);
  return (
    <li
      className={`has-[input:focus-visible]:outline has-[input:focus-visible]:outline-2 has-[input:focus-visible]:-outline-offset-2 has-[input:focus-visible]:outline-accent ${
        selected ? "bg-accent-soft" : ""
      }`}
    >
      <div className="relative flex select-none items-start gap-3 p-3 [-webkit-touch-callout:none]" {...hold}>
        <button
          type="button"
          onClick={selecting ? onToggle : onOpen}
          aria-label={selecting ? `${selected ? "Deselect" : "Select"} ${name}` : `Open ${name}`}
          className="absolute inset-0 rounded-none focus-visible:-outline-offset-2"
        />
        <span className={selecting ? "relative mt-[11px] h-[22px] w-[22px] shrink-0" : "sr-only"}>
          <input
            type="checkbox"
            aria-label={`Select ${name}`}
            checked={selected}
            onChange={onToggle}
            className="peer h-full w-full cursor-pointer appearance-none rounded-full border-2 border-muted outline-none checked:border-accent checked:bg-accent"
          />
          <IconCheck
            width={14}
            height={14}
            strokeWidth={3}
            aria-hidden="true"
            className="pointer-events-none absolute left-1 top-1 hidden text-brand-fg peer-checked:block"
          />
        </span>
        <span className="pointer-events-none h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-line bg-wash [&_svg]:h-4 [&_svg]:w-4">
          <ListPhoto photoPath={item.photoPath} category={item.category} subcategory={item.subcategory} size={44} />
        </span>
        <div className="pointer-events-none min-w-0 flex-1 space-y-1.5">
          <div className="text-lg font-semibold leading-snug text-ink"><ItemName name={name} /></div>
          {children}
        </div>
        {aside ? (
          <div className="pointer-events-none flex shrink-0 flex-col items-end gap-1.5">{aside}</div>
        ) : null}
      </div>
      {actions && !selecting ? <div className="flex gap-2 px-3 pb-3">{actions}</div> : null}
    </li>
  );
}

/** The amount at the right of a row. */
export function RowMoney({ children, unknown = false }: { children: ReactNode; unknown?: boolean }) {
  return (
    <span className={`tabular text-[17px] font-semibold leading-snug ${unknown ? "text-muted" : "text-ink"}`}>
      {children}
    </span>
  );
}

const ROW_BUTTON_TONES = {
  accent: "border-accent text-accent",
  clay: "border-clay text-clay",
  danger: "border-danger text-danger",
};

/** A small button under a list row. */
export function RowButton({
  tone,
  onClick,
  children,
}: {
  tone: keyof typeof ROW_BUTTON_TONES;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        if (!isRepeatClick(e)) onClick();
      }}
      // The pseudo-element makes the tap area taller than the pill.
      className={`relative rounded-full border px-3 py-1.5 text-xs font-semibold transition-opacity after:absolute after:-inset-y-1.5 after:inset-x-0 active:opacity-70 ${ROW_BUTTON_TONES[tone]}`}
    >
      {children}
    </button>
  );
}

export type ChipGroup = {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
};

/** The filters on phones: a row of chips for each, in place of the selects. */
export function FilterChips({ groups }: { groups: ChipGroup[] }) {
  return (
    <div className="-mx-4 space-y-2 sm:hidden">
      {groups.map((group) => (
        <div
          key={group.label}
          role="group"
          aria-label={group.label}
          className="flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {group.options.map((option) => {
            const on = option.value === group.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={on}
                onClick={() => group.onChange(option.value)}
                className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium ${
                  on ? "border-brand bg-brand text-brand-fg" : "border-line-strong bg-card text-ink"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
