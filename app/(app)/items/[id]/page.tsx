import { notFound } from "next/navigation";
import Link from "next/link";
import { getItem } from "@/lib/db";
import { formatDate, formatMoney, formatQuarter, FREQUENCY_LABELS, getItemStatusInfo, STATUS_LABELS } from "@/lib/format";
import { requireUser } from "@/lib/auth";
import { getCachedDisposals } from "@/lib/queries";
import { isOffloadedItem, safeReturnTo } from "@/lib/domain";
import { parsePositiveIntId } from "@/lib/validation";
import { PhotoLightbox } from "@/components/PhotoLightbox";
import { PhotoCredit } from "@/components/PhotoCredit";
import { ActiveSectionSync } from "@/components/NavigationContext";
import { StatusTag, CategoryTag } from "@/components/ui";
import { IconArrowLeft, IconPencil } from "@/components/icons";
import ItemActions from "./ItemActions";
import { DuplicateButton } from "./DuplicateButton";

export const dynamic = "force-dynamic";

export default async function ItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = searchParams ? await searchParams : {};
  const user = await requireUser(`/items/${id}`);
  const itemId = parsePositiveIntId(id);
  const item = itemId === null ? null : getItem(user.id, itemId);
  if (!item) notFound();

  // Determine back navigation link and label
  const rawReturnTo =
    typeof sp.returnTo === "string" && safeReturnTo(sp.returnTo, "") ? sp.returnTo : null;
  let backHref = "/items";
  let backLabel = "Inventory";

  const isOffloaded = isOffloadedItem(item);

  if (rawReturnTo && rawReturnTo.startsWith("/")) {
    backHref = rawReturnTo;
    if (rawReturnTo.startsWith("/purgatory")) {
      backLabel = "Purgatory";
    } else if (rawReturnTo.startsWith("/offloaded")) {
      backLabel = "Offloaded";
    } else if (rawReturnTo.startsWith("/wishlist")) {
      backLabel = "Wishlist";
    }
  } else if (item.status === "purgatory") {
    backHref = "/purgatory";
    backLabel = "Purgatory";
  } else if (isOffloaded) {
    backHref = "/offloaded";
    backLabel = "Offloaded";
  }

  const navSection =
    item.status === "purgatory" || rawReturnTo?.startsWith("/purgatory")
      ? "purgatory"
      : isOffloaded || rawReturnTo?.startsWith("/offloaded")
      ? "offloaded"
      : rawReturnTo?.startsWith("/wishlist")
      ? "wishlist"
      : "items";

  const disposals = getCachedDisposals(user.id).filter((d) => d.itemId === item.id);
  const statusInfo = getItemStatusInfo(item);

  const facts: { label: string; value: React.ReactNode }[] = [
    { label: "Brand", value: item.brand || "—" },
    { label: "Category", value: <CategoryTag category={item.category} /> },
    { label: "Subcategory", value: item.subcategory || "—" },
    { label: "Quality", value: item.quality || "—" },
    { label: "Location", value: item.location || "—" },
    { label: "Paid", value: <span className="tabular">{formatMoney(item.purchasePrice)}</span> },
    { label: "Value", value: <span className="tabular">{formatMoney(item.currentValue)}</span> },
    { label: "Date acquired", value: formatQuarter(item.purchaseDate) },
    ...(item.status === "purgatory"
      ? [{ label: "Added to purgatory", value: formatDate(item.purgatoryDate) }]
      : [
          {
            label: isOffloaded ? "Date offloaded" : "Planned replacement / Est. EOL",
            value: formatQuarter(item.offloadedDate),
          },
        ]),
    { label: "Frequency", value: FREQUENCY_LABELS[item.useFrequency] ?? item.useFrequency },
  ];

  return (
    <div className="space-y-7">
      <ActiveSectionSync section={navSection} />
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition-colors hover:text-ink"
      >
        <IconArrowLeft width={15} height={15} />
        {backLabel}
      </Link>

      <div className="grid gap-6 lg:gap-8">
        {/* ---------------- Main ---------------- */}
        <div className="space-y-6">
          <header className="animate-rise flex flex-col gap-5 sm:flex-row sm:items-start">
            <div className="space-y-1.5">
              <PhotoLightbox
                src={item.photoPath ? `/api/photos/${item.photoPath}` : null}
                alt={item.name}
              />
              {item.photoSource === "auto" && item.photoCredit ? (
                <div className="max-w-[220px]">
                  <PhotoCredit credit={item.photoCredit} url={item.photoCreditUrl} />
                </div>
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="display text-4xl leading-[1.1]">{item.name}</h1>
              <StatusTag status={statusInfo} />
            </div>
            {item.description ? (
              <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">
                {item.description}
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href={`/items/${item.id}/edit${rawReturnTo ? `?returnTo=${encodeURIComponent(rawReturnTo)}` : item.status === "purgatory" ? "?returnTo=/purgatory" : isOffloaded ? "?returnTo=/offloaded" : ""}`}
                className="btn-secondary"
              >
                <IconPencil width={15} height={15} />
                Edit details
              </Link>
              <DuplicateButton itemId={item.id} />
            </div>
            </div>
          </header>

          <div className="card grid grid-cols-2 gap-x-4 gap-y-5 p-6 sm:grid-cols-4">
            {facts.map((f) => (
              <div key={f.label}>
                <p className="label">{f.label}</p>
                <p className="text-sm text-ink">{f.value}</p>
              </div>
            ))}
          </div>

          <ItemActions item={item} />

          {disposals.length > 0 ? (
            <section className="card overflow-hidden">
              <div className="border-b border-line px-6 py-4">
                <h2 className="display text-lg">Disposal history</h2>
              </div>
              <ul className="divide-y divide-line">
                {disposals.map((d) => (
                  <li
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-sm"
                  >
                    <span className="text-ink">
                      {STATUS_LABELS[d.disposition] ?? d.disposition} ·{" "}
                      {formatDate(d.disposedAt)}
                      {d.channel ? ` · ${d.channel}` : ""}
                    </span>
                    <span className="tabular text-muted">
                      {/* An unknown amount renders as nothing at all — no
                          dangling separator before the notes. */}
                      {d.amount !== null ? formatMoney(d.amount) : ""}
                      {d.amount !== null && d.notes ? " · " : ""}
                      {d.notes}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
