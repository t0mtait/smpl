import { NextResponse } from "next/server";
import { apiUser } from "@/lib/auth";
import { restoreBackup } from "@/lib/db";
import { MAX_RESTORE_BYTES, parseBackup, readLimitedText } from "@/lib/restore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Add the contents of a JSON export to the signed-in account. */
export async function POST(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const text = await readLimitedText(req, MAX_RESTORE_BYTES);
  if (text === null) {
    return NextResponse.json({ error: "The file is larger than 10 MB." }, { status: 413 });
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "The file is not valid JSON." }, { status: 400 });
  }

  const parsed = parseBackup(json);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    return NextResponse.json({ ok: true, counts: restoreBackup(user.id, parsed.data) });
  } catch (err) {
    console.error("Restore failed:", err);
    return NextResponse.json({ error: "Restore failed. Nothing was added." }, { status: 500 });
  }
}
