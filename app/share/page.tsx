import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { listItems } from "@/lib/db";
import { buildShareSnapshot } from "@/lib/share";
import { ShareCard } from "@/components/ShareCard";
import { IconArrowLeft } from "@/components/icons";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Your declutter report",
  robots: { index: false, follow: false },
};

/**
 * The owner's own report page.
 *
 * Behind the login: these are the account holder's numbers. The PUBLIC
 * card that gets shared lives at /s/[token] and is a separate page that
 * renders only aggregates.
 */
export default async function SharePage() {
  const user = await requireUser();
  const items = listItems(user.id);
  const purgatory = items.filter((i) => i.status === "purgatory").length;
  const snapshot = { ...buildShareSnapshot(user.id), inPurgatory: purgatory };

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <Link
        href="/"
        className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition-colors hover:text-ink"
      >
        <IconArrowLeft width={15} height={15} />
        Back to app
      </Link>
      <ShareCard
        snapshot={snapshot}
        displayName={user.name?.trim() || user.email.split("@")[0]}
      />
    </div>
  );
}
