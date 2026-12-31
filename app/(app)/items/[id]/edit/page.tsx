import { ItemName } from "@/components/ui";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getItem, listUserCategories } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { isOffloadedItem, safeReturnTo } from "@/lib/domain";
import { parsePositiveIntId } from "@/lib/validation";
import { IconArrowLeft } from "@/components/icons";
import { ActiveSectionSync } from "@/components/NavigationContext";
import ItemForm from "../../ItemForm";

export const dynamic = "force-dynamic";

export default async function EditItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ returnTo?: string }>;
}) {
  const { id } = await params;
  const sp = searchParams ? await searchParams : {};
  const user = await requireUser(`/items/${id}/edit`);
  const itemId = parsePositiveIntId(id);
  const item = itemId === null ? null : getItem(user.id, itemId);
  if (!item) notFound();
  const initialCategories = listUserCategories(user.id);

  const isOffloaded = isOffloadedItem(item);

  const rawReturnTo =
    typeof sp.returnTo === "string" && safeReturnTo(sp.returnTo, "") ? sp.returnTo : null;
  const navSection =
    item.status === "purgatory" || rawReturnTo?.startsWith("/purgatory")
      ? "purgatory"
      : isOffloaded || rawReturnTo?.startsWith("/offloaded")
      ? "offloaded"
      : rawReturnTo?.startsWith("/wishlist")
      ? "wishlist"
      : "items";

  const backHref = `/items/${item.id}${rawReturnTo ? `?returnTo=${encodeURIComponent(rawReturnTo)}` : ""}`;

  return (
    <div className="mx-auto max-w-3xl space-y-4 sm:space-y-7">
      <ActiveSectionSync section={navSection} />
      <header className="animate-rise">
        <p className="eyebrow max-sm:hidden">Edit</p>
        <h1 className="display text-2xl leading-tight sm:mt-2 sm:text-4xl">
          <ItemName name={item.name} />
        </h1>
        <Link
          href={backHref}
          className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition-colors hover:text-ink"
        >
          <IconArrowLeft width={15} height={15} />
          Back to item
        </Link>
      </header>
      <ItemForm item={item} initialCategories={initialCategories} />
    </div>
  );
}
