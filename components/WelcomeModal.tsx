"use client";

import { useEffect, useRef, useState } from "react";
import { IconBox, IconFlame, IconHeart } from "@/components/icons";
import { NEW_ACCOUNT_COOKIE } from "@/lib/new-account";

// The same words as `Introduction.pages` in the iPhone app.
const PAGES = [
  {
    icon: <IconBox width={26} height={26} />,
    title: "Inventory",
    body: "Everything you own, in one place. Add a photo, what you paid and what it is worth now.",
  },
  {
    icon: <IconFlame width={26} height={26} />,
    title: "Purgatory",
    body: "Not sure you still need something? Park it here for 30 days. If you miss it, keep it. If not, let it go.",
  },
  {
    icon: <IconHeart width={26} height={26} />,
    title: "Wishlist",
    body: "Tempted to buy something? Put it here and wait. When the wait ends, add it to your inventory or remove it.",
  },
];

/** Call after signing up: the next page of the app opens the introduction. */
export function markNewAccount() {
  document.cookie = `${NEW_ACCOUNT_COOKIE}=1; path=/; max-age=3600; samesite=lax`;
}

/** Three pages on what the app is for, shown once to a new account. */
export function WelcomeModal() {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (document.cookie.split("; ").includes(`${NEW_ACCOUNT_COOKIE}=1`)) setOpen(true);
  }, []);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  if (!open) return null;

  const close = () => {
    document.cookie = `${NEW_ACCOUNT_COOKIE}=; path=/; max-age=0; samesite=lax`;
    setOpen(false);
  };
  const last = page === PAGES.length - 1;
  const { icon, title, body } = PAGES[page];

  return (
    <dialog
      ref={dialog}
      onClose={close}
      aria-labelledby="welcome-title"
      className="card m-auto w-[calc(100%-2rem)] max-w-md p-6 text-ink shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex flex-col items-center text-center" aria-live="polite">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-brand-fg">{icon}</span>
        <h2 id="welcome-title" className="display mt-4 text-2xl">{title}</h2>
        <p className="mt-2 min-h-[4.5rem] text-[15px] leading-relaxed text-ink-soft">{body}</p>
        <p className="mt-3 text-xs text-muted">{page + 1} of {PAGES.length}</p>
      </div>
      <div className="mt-5 flex gap-3">
        <button type="button" onClick={page === 0 ? close : () => setPage(page - 1)} className="btn-secondary flex-1">
          {page === 0 ? "Skip" : "Back"}
        </button>
        <button type="button" autoFocus onClick={last ? close : () => setPage(page + 1)} className="btn-primary flex-1">
          {last ? "Get started" : "Next"}
        </button>
      </div>
    </dialog>
  );
}
