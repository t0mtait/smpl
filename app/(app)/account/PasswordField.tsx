"use client";

import { useState } from "react";
import { IconEye, IconEyeOff } from "@/components/icons";

/** A labelled password input with a button that shows what was typed. */
export default function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  minLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  placeholder?: string;
  minLength?: number;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label className="label text-xs mb-1" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={shown ? "text" : "password"}
          className="input pr-8 text-xs sm:text-sm py-1.5 h-9"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          minLength={minLength}
          required
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
          tabIndex={-1}
          title={shown ? "Hide password" : "Show password"}
        >
          {shown ? <IconEyeOff width={14} height={14} /> : <IconEye width={14} height={14} />}
        </button>
      </div>
    </div>
  );
}
