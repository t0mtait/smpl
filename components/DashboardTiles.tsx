import type { ReactNode } from "react";
import Link from "next/link";
import { formatDays } from "@/lib/format";
import type { DashboardTiles as DashboardTilesData } from "@/lib/stats";
import { ItemName } from "@/components/ui";
import { EolChart } from "@/components/EolChart";

/** The height of a tile's body. Short windows get less, so the dashboard still fits without scrolling. */
export const TILE_BODY = "md:h-[144px] md:[@media(min-height:760px)]:h-[200px]";

/** The same height at the least, for a body that grows with what it holds. */
const GROWING_BODY = "flex flex-col md:min-h-[144px] md:[@media(min-height:760px)]:min-h-[200px]";

/** Days in Purgatory after which it is time to decide. */
const DECIDE_AFTER = 30;

function Tile({
  title,
  right,
  body = `${TILE_BODY} md:overflow-y-auto`,
  children,
}: {
  title: string;
  right?: ReactNode;
  body?: string;
  children: ReactNode;
}) {
  return (
    <section className="card min-w-0 p-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="display truncate text-[15px] leading-6">{title}</h2>
        {right}
      </div>
      <div className={body}>{children}</div>
    </section>
  );
}

/** An item's full name, over a bar of its days against the longest wait. */
function PurgatoryRow({ id, name, days, longest }: { id: number; name: string; days: number | null; longest: number }) {
  return (
    <Link
      href={`/items/${id}`}
      prefetch={false}
      className="flex min-h-11 flex-col justify-center gap-1 py-1 text-sm leading-5 text-ink hover:text-accent md:min-h-10"
    >
      <span className="flex items-baseline justify-between gap-3">
        <ItemName name={name} />
        <span className="tabular shrink-0 text-xs text-muted">{formatDays(days)}</span>
      </span>
      <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-line-soft">
        {days ? (
          <span
            className={`block h-full min-w-1.5 rounded-full ${days >= DECIDE_AFTER ? "bg-clay" : "bg-accent"}`}
            style={{ width: `${(days / longest) * 100}%` }}
          />
        ) : null}
      </span>
    </Link>
  );
}

function Total({ total, href, place }: { total: number; href: string; place: string }) {
  if (total === 0) return null;
  return (
    <Link
      href={href}
      aria-label={`${total} ${total === 1 ? "item" : "items"}, show in ${place}`}
      className="tabular shrink-0 text-xs font-medium text-accent"
    >
      {total}
    </Link>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted">{children}</p>;

export function DashboardTiles({ tiles }: { tiles: DashboardTilesData }): ReactNode {
  const { endOfLife, purgatory } = tiles;
  const longest = Math.max(DECIDE_AFTER, ...purgatory.items.map((item) => item.days ?? 0));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Tile
        title="EOL Summary"
        body={GROWING_BODY}
        right={<Total total={endOfLife.total} href="/items?sort=offloaded&direction=asc" place="Inventory" />}
      >
        {endOfLife.total === 0 ? (
          <Empty>No end of life estimates.</Empty>
        ) : (
          <EolChart timeline={endOfLife.timeline} currentQuarter={endOfLife.currentQuarter} />
        )}
      </Tile>
      <Tile
        title="Purgatory Summary"
        right={<Total total={purgatory.total} href="/purgatory" place="Purgatory" />}
      >
        {purgatory.total === 0 ? (
          <Empty>Purgatory is empty.</Empty>
        ) : (
          purgatory.items.map((item) => <PurgatoryRow key={item.id} {...item} longest={longest} />)
        )}
      </Tile>
    </div>
  );
}
