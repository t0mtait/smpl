import Link from "next/link";
import { ShareSnapshot, formatShareMoney, formatShareNumber } from "@/lib/share-types";

/**
 * The public share card.
 *
 * Server component: it renders only aggregate numbers, so there is no
 * reason for it to be on the client.
 */
export function PublicShareCard({ snapshot }: { snapshot: ShareSnapshot }) {
  return (
    <div className="card border-line bg-paper p-8 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="display flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-[22px] leading-none text-brand-fg">
          S
        </span>
        <div>
          <div className="text-lg font-semibold text-ink">smpl.</div>
          <div className="text-xs text-muted">Know what you own. Let go of what you don&apos;t.</div>
        </div>
      </div>

      <div className="mt-8">
        <p className="text-sm text-muted">I have let go of</p>
        <p className="display mt-1 text-6xl font-bold tracking-tight text-accent">
          {formatShareNumber(snapshot.itemsOffloaded)}
        </p>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
          of {formatShareNumber(snapshot.itemsTracked)} things I tracked — and got{" "}
          {formatShareMoney(snapshot.lifetimeRecovered, snapshot.currency)} back.
        </p>
      </div>

      <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-line-soft pt-6">
        <div>
          <dt className="text-xs uppercase tracking-widest text-muted">Recovered</dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            {formatShareMoney(snapshot.lifetimeRecovered, snapshot.currency)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-widest text-muted">Sold</dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            {formatShareNumber(snapshot.itemsSold)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-widest text-muted">Donated</dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            {formatShareNumber(snapshot.itemsDonated)}
          </dd>
        </div>
      </dl>

      <div className="mt-6 rounded-xl bg-wash/60 px-4 py-3 text-sm text-muted">
        Track your own stuff and let some of it go —{" "}
        <Link href="/" className="font-medium text-accent underline underline-offset-2">
          try smpl. free
        </Link>
        .
      </div>
    </div>
  );
}
