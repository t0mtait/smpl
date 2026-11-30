import { ShareSnapshot, formatShareMoney, formatShareNumber } from "./share-types";

/**
 * Draw the declutter report as a 1200x630 PNG, entirely in the browser.
 *
 * Uses only the aggregate ShareSnapshot (never item names, prices or
 * photos), so the image is as private as the share link. No token or
 * network call is needed.
 */
export function renderShareImage(snapshot: ShareSnapshot): Promise<Blob> {
  const w = 1200;
  const h = 630;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas unavailable"));

  const sans = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif";
  const serif = "'Instrument Serif', Georgia, serif";

  ctx.fillStyle = "#FBF9F5";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#E7E2D6";
  ctx.lineWidth = 12;
  ctx.strokeRect(24, 24, w - 48, h - 48);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#736E65";
  ctx.font = `600 18px ${sans}`;
  ctx.fillText("DECLUTTER REPORT", 80, 100);

  ctx.textAlign = "right";
  ctx.fillStyle = "#1E1D1A";
  ctx.font = `italic 700 40px ${serif}`;
  ctx.fillText("smpl.", w - 80, 102);
  ctx.textAlign = "left";

  ctx.fillStyle = "#1E1D1A";
  ctx.font = `italic 700 66px ${serif}`;
  ctx.fillText(
    `${formatShareNumber(snapshot.itemsOffloaded)} of ${formatShareNumber(snapshot.itemsTracked)} things, let go.`,
    80,
    200
  );

  const cards: { label: string; value: string; color: string }[] = [
    { label: "TRACKED", value: formatShareNumber(snapshot.itemsTracked), color: "#1E1D1A" },
    { label: "OFFLOADED", value: formatShareNumber(snapshot.itemsOffloaded), color: "#226B48" },
    { label: "RECOVERED", value: formatShareMoney(snapshot.lifetimeRecovered), color: "#1E1D1A" },
    { label: "IN PURGATORY", value: formatShareNumber(snapshot.inPurgatory), color: "#8F5E24" },
  ];
  const cardW = 240;
  const cardH = 190;
  const gap = 26;
  const cardY = 270;
  cards.forEach((c, i) => {
    const x = 80 + i * (cardW + gap);
    ctx.fillStyle = "#F3F0E8";
    ctx.beginPath();
    ctx.roundRect(x, cardY, cardW, cardH, 20);
    ctx.fill();
    ctx.fillStyle = "#8F897F";
    ctx.font = `600 15px ${sans}`;
    ctx.fillText(c.label, x + 24, cardY + 46);
    ctx.fillStyle = c.color;
    ctx.font = `600 52px ${sans}`;
    ctx.fillText(c.value, x + 24, cardY + 118);
  });

  ctx.fillStyle = "#E7E2D6";
  ctx.fillRect(80, 520, w - 160, 2);
  ctx.fillStyle = "#8F897F";
  ctx.font = `500 18px ${sans}`;
  ctx.fillText("Less clutter, clearer numbers.", 80, 565);
  ctx.textAlign = "right";
  ctx.fillStyle = "#1E1D1A";
  ctx.font = `600 18px ${sans}`;
  ctx.fillText("gosmpl.app", w - 80, 565);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image"))), "image/png")
  );
}
