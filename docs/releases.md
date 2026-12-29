# Releases: tag and release every push to `master`

Work items: GOSMPL-34.

Branch `releases`, from `origin/master` (3ce5df7). No migration, no UI, no app code, no new package.

## Slice

- **GOSMPL-34** add semantic releasing: "pushes to master should auto increment release. releases should be tagged in github."

Left out:

- **GOSMPL-50**: finished, waiting for the user to merge pull request #10. This slice does not need it and touches none of its files.
- **GOSMPL-22**: the owner's.
- **GOSMPL-32, GOSMPL-33**: Backlog, unrelated.

## Decisions

- **No `semantic-release` package.** `CLAUDE.md` allows no new npm packages. A short script works out the version, and `gh`, which GitHub's runners already have, creates the tag and the release.
- **Nothing is committed or pushed to `master`.** A push there deploys production. The git tag is the version. `version` in `package.json` stays `0.1.0`; nothing reads it.
- **Every push to `master` gets a release**, as the ticket says, including one with only `docs:` or unprefixed commits (those are patches).
- **The first release is `v1.0.0`**, which is also where `semantic-release` starts. The app is already live.
- **A failed release never stops a deploy.** Railway waits for the CI workflow run and skips the deploy if the run fails, so the job uses `continue-on-error: true` and a short timeout.

## 1. Version script: `scripts/next-version.mjs` (new)

Prints the tag the current commit should be released as, or nothing if it is already released. It only reads git. It does not use the network and changes nothing.

Exports, exactly:

```ts
/** The tag after the highest release tag, given the commit messages since it. */
export function nextTag(tags: string[], messages: string[]): string;

/** The tag HEAD should get, or null if a release already contains it. */
export function tagForHead(cwd?: string): string | null; // cwd defaults to process.cwd()
```

A **release tag** matches `/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/`. Every other tag (`v1.2`, `1.2.3`, `v1.2.3-beta`, `nightly`) is ignored everywhere.

### `nextTag(tags, messages)`

1. Keep only release tags. If none are left, return `"v1.0.0"`, whatever the messages are.
2. Take the highest by comparing major, then minor, then patch **as numbers** (`v1.10.0` is above `v1.9.0`). The order of `tags` does not matter.
3. The bump is the largest any message asks for:

   | Bump | Rule for one message |
   |---|---|
   | major | the message matches `/^[a-z]+(\([^)]*\))?!:/i`, or `/^BREAKING[ -]CHANGE:/m` |
   | minor | the message matches `/^feat(\([^)]*\))?:/i` |
   | patch | anything else, and also when `messages` is empty |

   Only the last major pattern has the `m` flag. The other two must match at the very start of the message, so `Revert "feat: x"` is a patch. Trim each message before testing it.
4. Major: `v(M+1).0.0`. Minor: `vM.(m+1).0`. Patch: `vM.m.(p+1)`.

### `tagForHead(cwd)`

Run git with `execFileSync("git", args, { cwd, encoding: "utf8" })`, never through a shell. A git error is thrown, not caught.

1. `git rev-parse --is-shallow-repository`. If it prints `true`, throw `new Error("The full git history is needed: check out with fetch-depth: 0.")`. Without the tags, the script would wrongly answer `v1.0.0`.
2. `git tag --contains HEAD`. If any line is a release tag, return `null`. This covers a re-run, and an older run that finishes after a newer commit was released.
3. `git tag --list` gives all tags. If there are no release tags, return `nextTag([], [])`.
4. `git log --no-merges -z --format=%B refs/tags/<highest release tag>..HEAD`. Split on `"\0"` and drop blank entries.
5. Return `nextTag(tags, messages)`.

Use one unexported helper to find the highest release tag, shared by both functions.

### Command line

When run directly (use the same check as the end of `scripts/restore-drill.mjs`), print the tag and a newline to stdout, or print nothing for `null`. Exit `0` in both cases. A thrown error exits non-zero by itself. Start the file with a short comment that says what it does and that `ci.yml` uses it.

## 2. CI job: `.github/workflows/ci.yml`

Leave the triggers, the top-level `permissions: contents: read`, and the `test` and `docker` jobs as they are. Add this as the **last** job:

```yaml
  # Tags the tested commit and creates a GitHub release. It never pushes to
  # master, which would deploy again. Railway skips the deploy when this
  # workflow fails, so a failed release must not fail it.
  release:
    if: github.event_name == 'push' && github.ref == 'refs/heads/master'
    needs: [test, docker]
    runs-on: ubuntu-latest
    timeout-minutes: 5
    continue-on-error: true
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: |
          tag=$(node scripts/next-version.mjs)
          if [ -z "$tag" ]; then
            echo "This commit is already released."
            exit 0
          fi
          gh release create "$tag" --target "$GITHUB_SHA" --title "$tag" --generate-notes
        env:
          GH_TOKEN: ${{ github.token }}
```

Why it is safe:

- On a pull request the job is skipped, so nothing is released from a branch.
- `needs` means a failed test or image build is never released.
- `gh release create` makes the tag and the release together, on the tested commit.
- A tag made with the workflow's own token starts no other workflow, and Railway deploys only the `master` branch.
- If two pushes finish within the same few seconds, both may ask for the same tag. The second fails without blocking its deploy, and its commits go into the next release, because the range always starts at the last tag.

GitHub refuses this token when the target commit changes workflow files *relative to the default branch*. The target is the head of `master`, so there should be no difference, but only the first real run can prove it. If it is refused, the deploy still goes ahead and the next push releases.

## 3. README: `README.md`

Add this section between `## Testing` and `## License`, with the same `---` separators as the others:

```md
## Releases

Every push to `master` that passes CI gets a git tag and a [GitHub release](https://github.com/t0mtait/smpl/releases). The commit messages since the last release set the version:

- **Major:** a type with `!`, such as `feat!: …`, or a line starting with `BREAKING CHANGE:`
- **Minor:** `feat: …`
- **Patch:** anything else

The tag is the version; the one in `package.json` is not updated.
```

## 4. Open items from `audit.md`

The last audit has no high or medium findings. Its two low ones are about smoke steps that exist only in pull request #10, so they cannot be changed on this branch without basing it on unmerged work:

- `scripts/smoke.mjs`: check that the empty message is in the vertical middle of the chart's space. **Not in this slice.**
- `scripts/smoke.mjs`: compare the empty tile's height with its height once an item is added. **Not in this slice.**

Task for the code-pusher: none; do not edit `scripts/smoke.mjs`. Task for the auditor: carry both over in the new `audit.md`, to be done in the first slice after pull request #10 is merged.

## Files, in order

1. `scripts/next-version.mjs` (new)
2. `.github/workflows/ci.yml`
3. `tests/release.test.mjs` (new)
4. `scripts/run-tests.mjs`: add `runSuite("release", [path.join(ROOT, "tests", "release.test.mjs")]);` after the `csv-import` line. It is plain ESM, like `restore-drill`, so it needs no `tsc` entry.
5. `README.md`

Touch nothing else. No Dockerfile change: the script runs in CI, not in the image.

## Tests: `tests/release.test.mjs`

Use the same `check(label, cond, detail)` helper, closing summary and exit code as `tests/restore-drill.test.mjs`. Do not call `gh` or the network. Labels, exactly:

**`nextTag`**

| Label | Input | Expected |
|---|---|---|
| `the first release is v1.0.0` | `[]`, `["feat!: x"]`; and `["nightly", "v1.2", "2.0.0", "v3.0.0-beta"]`, `["fix: x"]` | `v1.0.0` for both |
| `a fix is a patch` | `["v1.2.3"]`, `["fix: x"]` | `v1.2.4` |
| `any other message is a patch` | `["v1.2.3"]` with each of `["docs(spec): x"]`, `["Tidy up"]`, `['Revert "feat: x"']`, `["fix: x\n\nfeat: y"]`, `[]` | `v1.2.4` for each |
| `a feature is a minor` | `["v1.2.3"]` with `["fix: x", "feat: y"]`, and with `["feat(ui): y"]` | `v1.3.0` for both |
| `a breaking change is a major` | `["v1.2.3"]` with each of `["feat!: x"]`, `["fix(api)!: x", "feat: y"]`, `["fix: x\n\nBREAKING CHANGE: y"]`, `["fix: x\n\nBREAKING-CHANGE: y"]` | `v2.0.0` for each |
| `BREAKING CHANGE inside a sentence does not count` | `["v1.2.3"]`, `["fix: x\n\nNot a BREAKING CHANGE: y"]` | `v1.2.4` |
| `versions compare as numbers` | `["v1.10.0", "v1.9.0", "v1.2.30"]`, `["fix: x"]` | `v1.10.1` |
| `tags that are not releases are ignored` | `["v1.2.3", "v9.0.0-beta", "v8"]`, `["fix: x"]` | `v1.2.4` |

**`tagForHead`**, in a temporary git repository under `process.env.SMPL_DATA_DIR`

Run every git command in the test with this environment, so the machine's git settings (signing, hooks, default branch) do not matter: `{ ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.com", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.com" }`. Create the repository with `git init -b master` and commits with `git commit --allow-empty -m <message>`. In order, in one repository:

1. `a repository with no tags gets v1.0.0`: one commit `feat: one`; expect `v1.0.0`.
2. `a released commit gets no tag`: `git tag v1.0.0`; expect `null`.
3. `an unrelated tag does not count as a release`: commit `fix: two`, `git tag nightly`; expect `v1.0.1`.
4. `commits since the last release are counted, through a merge`: make branch `side`, commit `feat: three` on it, go back to `master`, `git merge --no-ff side -m "Merge side"`; expect `v1.1.0`.
5. `features before the last release are not counted`: `git tag v1.1.0`, then commit `docs: four`; expect `v1.1.1`.
6. `an older commit already in a release gets no tag`: `git tag v1.1.1`, then `git checkout --detach HEAD~1`; expect `null`.
7. `the command prints the tag, or nothing`: go back to `master` and run `process.execPath` with the absolute path of `scripts/next-version.mjs` and `cwd` set to the repository. Expect status 0 and empty stdout. Commit `feat: five`, run it again, and expect status 0 and stdout `v1.2.0\n`.
8. `a shallow clone is refused`: `git clone --depth 1 file://<repository> <second folder>`, then run the command there. Expect a non-zero status and stderr containing `fetch-depth: 0`.

**The workflow**, read as text from `.github/workflows/ci.yml`. There is no YAML parser to use. Take the release job as everything from the line `  release:` to the end of the file.

- `only a push to master is released`: the job contains `if: github.event_name == 'push' && github.ref == 'refs/heads/master'`.
- `a release waits for the tests and the image`: it contains `needs: [test, docker]`.
- `a failed release does not fail the run`: it contains `continue-on-error: true` and `timeout-minutes: 5`.
- `the release job reads the full history`: it contains `fetch-depth: 0`.
- `the tested commit is what gets tagged`: it contains `--target "$GITHUB_SHA"`.
- `only the release job can write`: `contents: write` occurs once in the whole file, inside the release job, and the part before it contains `permissions:\n  contents: read`.
- `CI never pushes to the repository`: the whole file does not contain `git push`.

## Acceptance criteria

There is no UI, so nothing to check at 1440px, 1024px or 390px. The existing smoke test must pass unchanged.

| # | Criterion | Test |
|---|---|---|
| 1 | The version goes up by major, minor or patch from the commit messages since the last release | the eight `nextTag` tests; `tagForHead` 3, 4 and 5 |
| 2 | The first release is `v1.0.0` | `the first release is v1.0.0`; `a repository with no tags gets v1.0.0` |
| 3 | A commit is never released twice | `a released commit gets no tag`; `an older commit already in a release gets no tag` |
| 4 | Missing history stops the release instead of giving a wrong version | `a shallow clone is refused`; `the release job reads the full history` |
| 5 | Only a tested push to `master` is released, and the tag is on that commit | `only a push to master is released`; `a release waits for the tests and the image`; `the tested commit is what gets tagged` |
| 6 | A failed release does not stop a deploy, and a release does not cause one | `a failed release does not fail the run`; `CI never pushes to the repository` |
| 7 | Only the release job has write access | `only the release job can write` |
| 8 | The job gets its version from the script's output | `the command prints the tag, or nothing` |

**Can only be seen after the merge:** the tag and release appearing on GitHub. On the pull request, CI must show `release` as skipped. After the merge, check that `v1.0.0` exists, points at the merge commit, and that production deployed once.

## Commit

One commit: `feat: tag and release every push to master (GOSMPL-34)`. In the pull request text, say that merging it creates `v1.0.0`, and that someone who wants another starting version should push the tag one step below it to `master`'s current head before merging (`v0.1.0` gives `v0.2.0` for a `feat:` commit).
