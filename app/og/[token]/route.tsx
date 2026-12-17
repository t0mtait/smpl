import { ImageResponse } from "next/og";
import { getUserByShareToken, listItems } from "@/lib/db";
import { getStats } from "@/lib/stats";
import { buildShareSnapshot, formatShareMoney, formatShareNumber } from "@/lib/share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The dynamic OG image for a share link.
 *
 * This route is PUBLIC — a social platform's crawler fetches it with no
 * session — so it renders ONLY the aggregate numbers: never item names,
 * locations, photos, prices, or the owner's name. The token in the URL is
 * the secret, and it is 32 hex characters of crypto randomness, so it
 * cannot be guessed or enumerated.
 *
 * Everything it exposes is already visible to anyone the owner chose to
 * share the link with.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;

  const user = getUserByShareToken(token);
  const stats = user ? getStats(user.id) : null;

  if (!user || !stats) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#faf8f4",
            color: "#1c1917",
            fontSize: 64,
            fontWeight: 700,
          }}
        >
          smpl.
        </div>
      ),
      { width: 1200, height: 630 }
    );
  }

  const items = listItems(user.id);
  const purgatory = items.filter((i) => i.status === "purgatory").length;
  const s = { ...buildShareSnapshot(user.id), inPurgatory: purgatory };

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#faf8f4",
          padding: 72,
          fontFamily: "sans-serif",
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 20,
              background: "#c2643f",
              color: "#faf8f4",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 36,
              fontWeight: 700,
            }}
          >
            S
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 34, fontWeight: 700, color: "#1c1917" }}>
              smpl.
            </div>
            <div style={{ fontSize: 22, color: "#78716c" }}>
              Know what you own. Let go of what you don't.
            </div>
          </div>
        </div>

        {/* Headline number */}
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 30, color: "#78716c", marginBottom: 8 }}>
            I have let go of
          </div>
          <div
            style={{
              fontSize: 150,
              fontWeight: 800,
              lineHeight: 1,
              color: "#c2643f",
              letterSpacing: -4,
            }}
          >
            {formatShareNumber(s.itemsOffloaded)}
          </div>
          <div style={{ fontSize: 30, color: "#57534e", marginTop: 8 }}>
            of {formatShareNumber(s.itemsTracked)} things I tracked — and got{" "}
            {formatShareMoney(s.lifetimeRecovered, s.currency)} back.
          </div>
        </div>

        {/* Footer stats */}
        <div style={{ display: "flex", gap: 56 }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 52, fontWeight: 700, color: "#1c1917" }}>
              {formatShareMoney(s.lifetimeRecovered, s.currency)}
            </div>
            <div style={{ fontSize: 22, color: "#78716c" }}>recovered</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 52, fontWeight: 700, color: "#1c1917" }}>
              {formatShareNumber(s.itemsSold)}
            </div>
            <div style={{ fontSize: 22, color: "#78716c" }}>sold</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 52, fontWeight: 700, color: "#1c1917" }}>
              {formatShareNumber(s.itemsDonated)}
            </div>
            <div style={{ fontSize: 22, color: "#78716c" }}>donated</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 52, fontWeight: 700, color: "#1c1917" }}>
              {formatShareNumber(s.inPurgatory)}
            </div>
            <div style={{ fontSize: 22, color: "#78716c" }}>in purgatory</div>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
