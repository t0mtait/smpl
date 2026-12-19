"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Shared inline cell editor. Every table uses the same keyboard rules:
 * Enter saves, Escape cancels, and blur saves — exactly once.
 */
type Option = { value: string; label: string };

interface InlineEditorProps {
  type: "text" | "number" | "date" | "select";
  /** Current value as a string ("" for unknown). */
  value: string;
  options?: Option[];
  placeholder?: string;
  className?: string;
  onSave: (value: string) => void;
  onCancel: () => void;
}

export function InlineEditor({
  type,
  value,
  options,
  placeholder,
  className = "",
  onSave,
  onCancel,
}: InlineEditorProps) {
  const done = useRef(false);
  const ref = useRef<HTMLInputElement & HTMLSelectElement>(null);

  useEffect(() => {
    ref.current?.focus();
    if (type !== "select") ref.current?.select?.();
  }, [type]);

  const finish = (save: boolean, next: string) => {
    if (done.current) return;
    done.current = true;
    if (save && next !== value) onSave(next);
    else onCancel();
  };

  const base = `input py-0.5 px-2 text-xs h-7 ${className}`;

  if (type === "select") {
    return (
      <select
        ref={ref}
        defaultValue={value}
        className={base}
        onChange={(e) => finish(true, e.target.value)}
        onBlur={(e) => finish(false, e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") finish(false, value);
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {(options ?? []).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }

  return (
    <input
      ref={ref}
      type={type}
      defaultValue={value}
      placeholder={placeholder}
      min={type === "number" ? 0 : undefined}
      step={type === "number" ? "0.01" : undefined}
      className={base}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          finish(true, e.currentTarget.value);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(false, value);
        }
      }}
      onBlur={(e) => finish(true, e.target.value)}
    />
  );
}

/**
 * A cell that shows `children` until clicked, then swaps to an InlineEditor.
 */
export function InlineCell({
  editing,
  onStartEdit,
  children,
  title,
  className = "",
  editorClassName = "",
  ...editor
}: {
  editing: boolean;
  onStartEdit: () => void;
  children: ReactNode;
  title?: string;
  className?: string;
  /** Extra classes for the editor that opens in place of the cell. */
  editorClassName?: string;
} & Omit<InlineEditorProps, "className">) {
  if (editing) return <InlineEditor {...editor} className={editorClassName} />;
  return (
    <span
      role="button"
      tabIndex={0}
      title={title ?? "Click to edit"}
      onClick={(e) => {
        e.stopPropagation();
        onStartEdit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onStartEdit();
        }
      }}
      className={`-mx-1 inline-flex cursor-pointer items-center rounded px-1 py-1 transition-colors hover:bg-wash ${className}`}
    >
      {children}
    </span>
  );
}
