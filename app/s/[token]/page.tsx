import { notFound } from "next/navigation";
import { getUserByShareToken, listItems } from "@/lib/db";
import { getStats } from "@/lib/stats";
import { buildShareSnapshot, formatShareMoney, formatShareNumber } from "@/lib/share";
import { PublicShareCard } from "@/components/PublicShareCard";

export const dynamic = "force-dynamic";

/**
 * The public share page.
 *
 * Reachable by anyone holding the link, which is the point: it is what a
 * user posts. It shows AGGREGATE numbers only — never item names,
 * locations, photos, prices, or the owner's name — because a share card
 * that leaked "Canon EOS R5, $2,400, in the hall closet" would be a
 * privacy disaster.
 *
 * The token is 32 hex characters of crypto randomness, so it cannot be
 * guessed or enumerated.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const user = getUserByShareToken(token);
  if (!user) {
    return { title: "smpl." };
  }
  const stats = getStats(user.id);
  const items = listItems(user.id);
  const purgatory = items.filter((i) => i.status === "purgatory").length;
  const s = { ...buildShareSnapshot(user.id), inPurgatory: purgatory };

  const title = `${formatShareNumber(s.itemsOffloaded)} things let go of`;
  const description = `Tracking ${formatShareNumber(s.itemsTracked)} things and actually letting ${formatShareNumber(s.itemsOffloaded)} of them go — ${formatShareMoney(s.lifetimeRecovered)} recovered so far.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      images: [{ url: `/og/${token}`, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`/og/${token}`],
    },
  };
}

export default async function PublicSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const user = getUserByShareToken(token);
  if (!user) notFound();

  const stats = getStats(user.id);
  const items = listItems(user.id);
  const purgatory = items.filter((i) => i.status === "purgatory").length;
  const s = { ...buildShareSnapshot(user.id), inPurgatory: purgatory };

  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-4 py-12">
      <PublicShareCard snapshot={s} />
    </div>
  );
}
