/** Photo matching and the Openverse client. No network: fetch is injected. */
import {
  autoPhotoConfig,
  downloadPhoto,
  findPhoto,
  photoQueries,
  photoQueryKey,
  pickPhoto,
  resetAutoPhotoState,
} from "../lib/auto-photo.ts";

let failed = 0;
function check(label: string, cond: boolean, detail: unknown = ""): void {
  if (!cond) failed++;
  console.log(`  ${cond ? "ok  " : "FAIL"} ${label}${!cond && detail !== "" ? ` — ${String(detail)}` : ""}`);
}

const ID = "c50fd9db-493e-4cd3-8a13-6139550ef788";
const img = (title: string, extra: Record<string, unknown> = {}) => ({
  id: ID, title, creator: "Ann", license: "by", license_version: "2.0",
  foreign_landing_url: "https://www.flickr.com/photos/1", mature: false, ...extra,
});
const cfg = { clientId: "id", clientSecret: "secret" };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

async function main() {
  check("off without credentials", autoPhotoConfig({}) === null);
  check("off with half the credentials", autoPhotoConfig({ OPENVERSE_CLIENT_ID: "x" }) === null);
  check("key ignores case and spacing", photoQueryKey(" Phone  Case", "OtterBox") === photoQueryKey("phone case", "otterbox"));
  check("key changes with the name", photoQueryKey("Lamp", "") !== photoQueryKey("Desk", ""));
  check("long names get a second, shorter search",
    photoQueries("Commuter phone case", "Otterbox").join("/") === "otterbox commuter phone case/otterbox commuter case");
  check("nothing to search for", photoQueries("!", "").length === 0);

  const case_ = pickPhoto([img("Samsung Galaxy Otterbox case"), img("OtterBox Commuter Case for HTC")], "Commuter phone case", "Otterbox");
  check("brand and name match", case_?.credit === "“OtterBox Commuter Case for HTC” by Ann, CC BY 2.0, via Openverse", case_?.credit);
  check("brand must appear", pickPhoto([img("Commuter phone case")], "Commuter phone case", "Otterbox") === null);
  check("closest title wins", pickPhoto([img("Om Yoga Mat Bag"), img("Yoga mats")], "Yoga mat", "")?.credit.startsWith("“Yoga mats”") === true);
  check("unrelated titles are refused", pickPhoto([img("Bacon shadows")], "Tent", "") === null);
  check("mature results are refused", pickPhoto([img("Tent", { mature: true })], "Tent", "") === null);
  check("a malformed id is refused", pickPhoto([img("Tent", { id: "../../x" })], "Tent", "") === null);

  resetAutoPhotoState();
  const urls: string[] = [];
  const api = async (url: string) => {
    urls.push(url);
    if (url.includes("auth_tokens")) return json({ access_token: "t", expires_in: 36000 });
    return json({ results: url.includes("phone") ? [] : [img("OtterBox Commuter Case")] });
  };
  const found = await findPhoto("Commuter phone case", "Otterbox", cfg, api);
  check("falls back to the shorter search", found.outcome === "found" && urls.length === 3, urls.length);
  await findPhoto("Tent", "", cfg, api);
  check("the token is reused", urls.filter((u) => u.includes("auth_tokens")).length === 1);

  resetAutoPhotoState();
  let calls = 0;
  const limited = async (url: string) => {
    calls++;
    return url.includes("auth_tokens")
      ? json({ access_token: "t", expires_in: 36000 })
      : json({}, 429, { "Retry-After": "60" });
  };
  const first = await findPhoto("Tent", "", cfg, limited);
  const before = calls;
  const second = await findPhoto("Tent", "", cfg, limited);
  check("429 is unavailable, not none", first.outcome === "unavailable" && second.outcome === "unavailable");
  check("429 pauses further calls", calls === before);
  resetAutoPhotoState();
  const offline = await findPhoto("Tent", "", cfg, async () => { throw new TypeError("offline"); });
  check("offline is unavailable", offline.outcome === "unavailable");

  const bytes = (type: string) => async () => new Response(new Uint8Array([1, 2]), { headers: { "Content-Type": type } });
  check("jpeg is accepted", (await downloadPhoto(ID, bytes("image/jpeg")))?.ext === "jpg");
  check("html is refused", (await downloadPhoto(ID, bytes("text/html"))) === null);
  check("bad id is never fetched", (await downloadPhoto("../x", bytes("image/jpeg"))) === null);

  console.log(failed ? `\n${failed} failed` : "\nAll auto-photo checks passed");
  process.exit(failed ? 1 : 0);
}
void main();
