"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { IconChevronDown } from "@/components/icons";

/**
 * One group of the Profile page, under a heading that opens and closes it.
 * Closing it keeps what was typed. A link to its `id` opens it.
 */
export default function AccountSection({
  id,
  title,
  badge,
  defaultOpen = false,
  children,
}: {
  id: string;
  title: string;
  badge?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const ref = useRef<HTMLElement>(null);
  const headingId = useId();

  useEffect(() => {
    if (window.location.hash === `#${id}`) {
      requestAnimationFrame(() => {
        setOpen(true);
        requestAnimationFrame(() => ref.current?.scrollIntoView());
      });
    }
    // A link on this page to this page changes the address without an event.
    const onClick = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest(`a[href$="#${id}"]`)) setOpen(true);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [id]);

  return (
    <section ref={ref} id={id} aria-labelledby={headingId} className="card scroll-mt-20">
      <h2 className="display text-lg">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex min-h-[56px] w-full items-center gap-2.5 rounded-2xl px-4 text-left hover:text-accent sm:px-5"
        >
          <span id={headingId}>{title}</span>
          {badge}
          <IconChevronDown
            aria-hidden="true"
            width={18}
            height={18}
            className={`ml-auto shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h2>
      <div hidden={!open}>
        <div className="px-4 pb-4 pt-1 sm:px-5 sm:pb-5">{children}</div>
      </div>
    </section>
  );
}
