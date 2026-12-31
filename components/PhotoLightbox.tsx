"use client";

import { useEffect, useState } from "react";

/**
 * An item photo that opens full-size on click. Renders nothing when there is
 * no photo, so un-photographed items stay calm.
 */
export function PhotoLightbox({ src, alt }: { src?: string | null; alt: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!src) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group block h-[280px] w-full shrink-0 overflow-hidden rounded-2xl border border-line bg-wash sm:h-44 sm:w-44"
        aria-label={`View photo of ${alt}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </button>
      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${alt} photo`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 animate-fade"
          onClick={() => setOpen(false)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className="max-h-full max-w-full rounded-xl object-contain shadow-lift"
          />
        </div>
      ) : null}
    </>
  );
}
