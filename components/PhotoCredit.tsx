import { sanitizeExternalUrl } from "@/lib/domain";

/** The credit an automatic photo's licence requires. */
export function PhotoCredit({ credit, url }: { credit: string; url: string }) {
  const href = sanitizeExternalUrl(url);
  return (
    <p className="text-[11px] text-muted">
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className="underline hover:text-ink">
          {credit}
        </a>
      ) : (
        credit
      )}
    </p>
  );
}
