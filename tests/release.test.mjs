/** The release version script in a throwaway repository, and the CI job that runs it. */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { nextTag, tagForHead } from "../scripts/next-version.mjs";

let passed = 0;
let failed = 0;
function check(label, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`  ok   ${label}`);
  } else {
    failed++;
    console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

/** Every [tags, messages] case must give `expected`. */
function gives(label, expected, cases) {
  const got = cases.map(([tags, messages]) => nextTag(tags, messages));
  check(label, got.every((tag) => tag === expected), got.join(", "));
}

const from = (...messageLists) => messageLists.map((messages) => [["v1.2.3"], messages]);

gives("the first release is v1.0.0", "v1.0.0", [
  [[], ["feat!: x"]],
  [["nightly", "v1.2", "2.0.0", "v3.0.0-beta"], ["fix: x"]],
]);
gives("a fix is a patch", "v1.2.4", from(["fix: x"]));
gives(
  "any other message is a patch",
  "v1.2.4",
  from(["docs(spec): x"], ["Tidy up"], ['Revert "feat: x"'], ["fix: x\n\nfeat: y"], [])
);
gives("a feature is a minor", "v1.3.0", from(["fix: x", "feat: y"], ["feat(ui): y"]));
gives(
  "a breaking change is a major",
  "v2.0.0",
  from(["feat!: x"], ["fix(api)!: x", "feat: y"], ["fix: x\n\nBREAKING CHANGE: y"], ["fix: x\n\nBREAKING-CHANGE: y"])
);
gives("BREAKING CHANGE inside a sentence does not count", "v1.2.4", from(["fix: x\n\nNot a BREAKING CHANGE: y"]));
gives("versions compare as numbers", "v1.10.1", [[["v1.10.0", "v1.9.0", "v1.2.30"], ["fix: x"]]]);
gives("tags that are not releases are ignored", "v1.2.4", [[["v1.2.3", "v9.0.0-beta", "v8"], ["fix: x"]]]);

// This machine's git settings (signing, hooks, default branch) must not matter,
// including for the git calls the script makes itself.
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
});

const repo = path.join(process.env.SMPL_DATA_DIR, "repo");
fs.mkdirSync(repo);
const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: "pipe" });
const commit = (message) => git("commit", "--allow-empty", "-m", message);
const script = path.resolve("scripts/next-version.mjs");
const run = (cwd) => spawnSync(process.execPath, [script], { cwd, encoding: "utf8" });
function head(label, expected) {
  const got = tagForHead(repo);
  check(label, got === expected, String(got));
}

git("init", "-b", "master");
commit("feat: one");
head("a repository with no tags gets v1.0.0", "v1.0.0");

git("tag", "v1.0.0");
head("a released commit gets no tag", null);

commit("fix: two");
git("tag", "nightly");
head("an unrelated tag does not count as a release", "v1.0.1");

git("checkout", "-b", "side");
commit("feat: three");
git("checkout", "master");
git("merge", "--no-ff", "side", "-m", "Merge side");
head("commits since the last release are counted, through a merge", "v1.1.0");

git("tag", "v1.1.0");
commit("docs: four");
head("features before the last release are not counted", "v1.1.1");

git("tag", "v1.1.1");
// Has no release tag of its own, but v1.1.0 contains it.
git("checkout", "--detach", "HEAD~2");
head("an older commit already in a release gets no tag", null);

git("checkout", "master");
const released = run(repo);
commit("feat: five");
const unreleased = run(repo);
check(
  "the command prints the tag, or nothing",
  released.status === 0 && released.stdout === "" && unreleased.status === 0 && unreleased.stdout === "v1.2.0\n",
  JSON.stringify([released.status, released.stdout, unreleased.status, unreleased.stdout])
);

const shallow = path.join(process.env.SMPL_DATA_DIR, "shallow");
git("clone", "--depth", "1", `file://${repo}`, shallow);
const refused = run(shallow);
check("a shallow clone is refused", refused.status !== 0 && refused.stderr.includes("fetch-depth: 0"), refused.stderr);

const workflow = fs.readFileSync(".github/workflows/ci.yml", "utf8");
const at = workflow.indexOf("\n  release:\n");
const job = at === -1 ? "" : workflow.slice(at + 1);
check(
  "only a push to master is released",
  job.includes("if: github.event_name == 'push' && github.ref == 'refs/heads/master'")
);
check("a release waits for every check and the image", job.includes("needs: [test, smoke, webkit, docker]"));
check(
  "a failed release does not fail the run",
  job.includes("continue-on-error: true") && job.includes("timeout-minutes: 5")
);
check("the release job reads the full history", job.includes("fetch-depth: 0"));
check("the tested commit is what gets tagged", job.includes('--target "$GITHUB_SHA"'));
check(
  "only the release job can write",
  workflow.split("contents: write").length === 2 &&
    job.includes("contents: write") &&
    workflow.slice(0, at).includes("permissions:\n  contents: read")
);
check("CI never pushes to the repository", !workflow.includes("git push"));

console.log(`\nRelease tests: ${passed} passed, ${failed} failed.`);
process.exit(failed > 0 ? 1 : 0);
