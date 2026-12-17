"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export default function WishlistBookmarklet({ origin }: { origin: string }) {
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLAnchorElement | null>(null);

  const href = useMemo(() => {
    const code = `(function(){var t=document.title.trim().slice(0,120);var m=document.querySelector('meta[property="product:price:amount"],meta[property="og:price:amount"],[itemprop="price"]');var p=m?(m.getAttribute('content')||m.textContent||'').replace(/[^0-9.]/g,''):'';var u=location.href;window.open('${origin}/wishlist?add=1&name='+encodeURIComponent(t)+'&price='+encodeURIComponent(p)+'&url='+encodeURIComponent(u),'_blank');})();`;
    return `javascript:${encodeURIComponent(code)}`;
  }, [origin]);

  useEffect(() => {
    if (show && ref.current) {
      // Set href directly on the DOM node so React 19 doesn't block javascript: URLs.
      ref.current.setAttribute("href", href);
    }
  }, [show, href]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-shell/60 px-4 py-2.5 text-xs">
      <span className="text-muted">
        Log an impulse in 1 click from any store page using the{" "}
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          className="font-semibold text-accent underline-offset-2 hover:underline"
        >
          Quick-add bookmarklet
        </button>
        .
      </span>
      {show && (
        <div className="mt-2 w-full border-t border-line pt-2.5 flex flex-wrap items-center gap-3">
          <a
            ref={ref}
            onClick={(e) => e.preventDefault()}
            title="Drag this button to your bookmarks bar"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 font-semibold text-brand-fg shadow-sm cursor-grab"
          >
            + Add to smpl.
          </a>
          <span className="text-muted">Drag this button to your bookmarks bar, or</span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(href).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              });
            }}
            className="btn-secondary px-2.5 py-1 text-xs"
          >
            {copied ? "Copied!" : "Copy bookmarklet URL"}
          </button>
        </div>
      )}
    </div>
  );
}
