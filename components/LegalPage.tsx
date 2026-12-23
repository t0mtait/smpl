import Link from "next/link";
import { CONTACT_EMAIL, OPERATOR_NAME } from "@/lib/legal";

/** Shared frame for the privacy and terms pages. */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <p className="text-[13px]">
        <Link href="/" className="font-medium text-ink hover:text-accent">
          ← smpl.
        </Link>
      </p>
      <h1 className="display mt-4 text-3xl sm:text-4xl">{title}</h1>
      <p className="mt-2 text-[13px] text-muted">Last updated 23 December 2026.</p>
      <p className="mt-4 text-sm leading-relaxed text-ink-soft">
        This page describes gosmpl.app. smpl. is open source: a self-hosted copy is run by its own operator,
        who decides how it handles data and on what terms.
      </p>
      {OPERATOR_NAME && <p className="mt-3 text-sm text-ink-soft">gosmpl.app is run by {OPERATOR_NAME}.</p>}
      {children}
      {CONTACT_EMAIL && (
        <LegalSection title="Contact">
          <p>
            <a className="underline hover:text-accent" href={`mailto:${CONTACT_EMAIL}`}>
              {CONTACT_EMAIL}
            </a>
          </p>
        </LegalSection>
      )}
    </main>
  );
}

export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8 space-y-2 text-sm leading-relaxed text-ink-soft [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
      <h2 className="display text-xl text-ink">{title}</h2>
      {children}
    </section>
  );
}

export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex gap-3 ${className}`}>
      <Link href="/privacy" className="underline hover:text-accent">
        Privacy
      </Link>
      <Link href="/terms" className="underline hover:text-accent">
        Terms
      </Link>
    </span>
  );
}
