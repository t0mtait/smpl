import type { ReactNode } from "react";
import Link from "next/link";
import { formatDays } from "@/lib/format";
import type { DashboardTiles as DashboardTilesData } from "@/lib/stats";
import { EolTimelineTile, WishlistTimelineTile } from "@/components/DashboardTimelineTiles";

function Tile({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="display truncate text-[15px] leading-6">{title}</h2>
        {right}
      </div>
      <div className="md:min-h-[144px] md:max-h-[144px] md:overflow-y-auto">{children}</div>
    </section>
  );
}

function Row({ id, name, figure }: { id: number; name: string; figure: string }) {
  return (
    <Link
      href={`/items/${id}`}
      prefetch={false}
      className="flex h-11 items-center justify-between gap-3 text-sm text-ink hover:text-accent md:h-6"
    >
      <span className="truncate">{name}</span>
      <span className="tabular shrink-0 text-xs text-muted">{figure}</span>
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

export function DashboardTiles({ tiles, currency }: { tiles: DashboardTilesData; currency: string }): ReactNode {
  const { endOfLife, wishlist, purgatory } = tiles;
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Tile
        title="End of life"
        right={<Total total={endOfLife.total} href="/items?sort=offloaded&direction=asc" place="Inventory" />}
      >
        {endOfLife.total === 0 ? (
          <Empty>No end of life estimates.</Empty>
        ) : (
          <EolTimelineTile currentQuarter={endOfLife.currentQuarter} timeline={endOfLife.timeline} />
        )}
      </Tile>
      <Tile
        title="Wishlist"
        right={<Total total={wishlist.count} href="/wishlist" place="Wishlist" />}
      >
        {wishlist.count === 0 ? (
          <Empty>Nothing on your wishlist.</Empty>
        ) : (
          <WishlistTimelineTile
            count={wishlist.count}
            value={wishlist.value}
            today={wishlist.today}
            timeline={wishlist.timeline}
            currency={currency}
          />
        )}
      </Tile>
      <Tile
        title="Purgatory Summary"
        right={<Total total={purgatory.total} href="/purgatory" place="Purgatory" />}
      >
        {purgatory.total === 0 ? (
          <Empty>Purgatory is empty.</Empty>
        ) : (
          purgatory.items.map((item) => <Row key={item.id} id={item.id} name={item.name} figure={formatDays(item.days)} />)
        )}
      </Tile>
    </div>
  );
}
