import { requireUser } from "@/lib/auth";
import { getCachedItems } from "@/lib/queries";
import { buildShareSnapshot } from "@/lib/share";
import { ShareCard } from "@/components/ShareCard";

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
  const items = getCachedItems(user.id);
  const purgatory = items.filter((i) => i.status === "purgatory").length;
  const snapshot = { ...buildShareSnapshot(user.id), inPurgatory: purgatory };

  return (
    <div className="mx-auto max-w-2xl py-2 sm:py-4">
      <ShareCard
        snapshot={snapshot}
        displayName={user.name?.trim() || user.email.split("@")[0]}
      />
    </div>
  );
}
