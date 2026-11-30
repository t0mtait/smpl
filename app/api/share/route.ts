import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { getOrCreateShareToken } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Mint the signed-in account's share link.
 *
 * The token is created on first call and reused after that, so the link
 * the user shared keeps working. It is 32 hex characters of crypto
 * randomness -- the ONLY secret in the URL, and not derivable from the
 * user id or email.
 */
export async function POST() {
  const user = await apiUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  try {
    const token = getOrCreateShareToken(user.id);
    const base =
      process.env.APP_URL?.replace(/\/$/, "") ||
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      "https://gosmpl.app";
    return NextResponse.json({ url: `${base}/s/${token}`, token });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Could not create a share link" },
      { status: 500 }
    );
  }
}
