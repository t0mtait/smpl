/**
 * Prints the tag the current commit should be released as, or nothing if a
 * release already contains it. The release job in .github/workflows/ci.yml
 * uses it. It only reads git.
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const RELEASE_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** The highest release tag as { tag, parts }, or null if there is none. */
function highestRelease(tags) {
  let best = null;
  for (const tag of tags) {
    const match = RELEASE_TAG.exec(tag);
    if (!match) continue;
    const parts = match.slice(1).map(BigInt);
    const i = best ? parts.findIndex((n, j) => n !== best.parts[j]) : 0;
    if (!best || (i !== -1 && parts[i] > best.parts[i])) best = { tag, parts };
  }
  return best;
}

/** The tag after the highest release tag, given the commit messages since it. */
export function nextTag(tags, messages) {
  const highest = highestRelease(tags);
  if (!highest) return "v1.0.0";
  const [major, minor, patch] = highest.parts;
  const trimmed = messages.map((message) => message.trim());
  if (trimmed.some((m) => /^[a-z]+(\([^)]*\))?!:/i.test(m) || /^BREAKING[ -]CHANGE:/m.test(m))) {
    return `v${major + 1n}.0.0`;
  }
  if (trimmed.some((m) => /^feat(\([^)]*\))?:/i.test(m))) return `v${major}.${minor + 1n}.0`;
  return `v${major}.${minor}.${patch + 1n}`;
}

/** The tag HEAD should get, or null if a release already contains it. */
export function tagForHead(cwd = process.cwd()) {
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" });
  if (git("rev-parse", "--is-shallow-repository").trim() === "true") {
    throw new Error("The full git history is needed: check out with fetch-depth: 0.");
  }
  if (git("tag", "--contains", "HEAD").split("\n").some((tag) => RELEASE_TAG.test(tag))) return null;
  const tags = git("tag", "--list").split("\n");
  const highest = highestRelease(tags);
  if (!highest) return nextTag([], []);
  const messages = git("log", "--no-merges", "-z", "--format=%B", `refs/tags/${highest.tag}..HEAD`)
    .split("\0")
    .filter((message) => message.trim());
  return nextTag(tags, messages);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tag = tagForHead();
  if (tag) console.log(tag);
}
