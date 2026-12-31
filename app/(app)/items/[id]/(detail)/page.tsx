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
import { StatusTag, CategoryTag, fitName, ONE_LINE } from "@/components/ui";
import { IconArrowLeft, IconPencil } from "@/components/icons";
import ItemActions from "../ItemActions";
import { DuplicateButton } from "../DuplicateButton";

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
            label: isOffloaded ? "Date offloaded" : "Planned EOL",
            value: formatQuarter(item.offloadedDate),
          },
        ]),
    { label: "Frequency", value: FREQUENCY_LABELS[item.useFrequency] ?? item.useFrequency },
  ];

  return (
    <div className="space-y-4 sm:space-y-7">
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
        <div className="space-y-4 sm:space-y-6">
          <header className="flex flex-col gap-4 sm:flex-row sm:gap-5 sm:items-start">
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
            <div className="min-w-0 flex-1 max-sm:rounded-2xl max-sm:border max-sm:border-line max-sm:bg-card max-sm:p-3.5">
            <div className="flex flex-wrap items-center gap-3 [container-type:inline-size]">
              <h1 className="display max-w-full text-2xl leading-tight sm:text-4xl">
                <span className={ONE_LINE} style={fitName(item.name)}>{item.name}</span>
              </h1>
              <StatusTag status={statusInfo} />
            </div>
            {item.description ? (
              <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">
                {item.description}
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2 max-sm:[&>*]:flex-auto">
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

          <div className="card p-3.5 sm:grid sm:grid-cols-4 sm:gap-x-4 sm:gap-y-5 sm:p-6">
            {facts.map((f) => (
              <div key={f.label} className="max-sm:flex max-sm:items-center max-sm:justify-between max-sm:gap-4 max-sm:py-2">
                <p className="label max-sm:mb-0 max-sm:text-[13px] max-sm:font-normal max-sm:normal-case max-sm:tracking-normal">{f.label}</p>
                <p className="text-[13px] font-medium text-ink sm:text-sm sm:font-normal">{f.value}</p>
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
