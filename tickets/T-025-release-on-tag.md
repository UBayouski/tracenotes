# T-025: tracenotes decides the version and writes the notes of its own release

**Goal.** When the human pushes a version tag (`v0.1.0`), a workflow asks tracenotes two
questions about the commits since the previous tag: which version do they make, and what are
their release notes. If the tag is the version tracenotes computes, the workflow creates a
GitHub Release for the tag with those notes. If it is any other number, there is no release.

**Why.** The project note of Nov 4 gives the reason for choosing tracenotes: by week 4 the
factory uses its own product to describe its own releases. On Dec 2 the product is a gate
(T-042), publishes the notes of `main` (T-041, T-043) and audits a range (the
`release-notes-audit` skill). It has never made a release: the repository has no tag and no
GitHub Release, and `tracenotes version`, built on Day 7, is used by nothing. The backlog row
from Nov 4 said "generates its own CHANGELOG on tag"; a `CHANGELOG.md` would need a workflow
that commits to `main`, which this factory does not allow. A GitHub Release needs no commit.

**Investigation.** Done Dec 2 on `main` at `e12ce8f`, by reading `src/version.ts`,
`src/render.ts`, `scripts/build-site.ts`, `.github/workflows/pages.yml` and running the CLI and
`gh`.

- `git tag` prints nothing; `gh release list` prints nothing. `package.json` says `0.1.0`.
- `git log <format> origin/main | tracenotes version --current 0.0.0` gives `next: 0.1.0`,
  rule `feat`, 14 triggering commits of 133. So the first release the product computes is the
  version `package.json` already has. A breaking change below 1.0.0 also bumps the minor
  version (`breaking-pre-1.0`), so `0.1.0` holds whatever else is merged before the tag.
- `recommendVersion()` returns `bump: none` and `next === current` when no commit is a
  feature, fix or breaking change. Such a range makes no release.
- The product cannot select a range by tag (`README.md`, "Not yet"). The workflow does it with
  git: the previous tag is the nearest version tag on the first-parent line of the tag's
  commit (a version tag that came in through a merged branch is not a release of `main`) that
  has a GitHub Release (a tag a run refused has none and must not block the next tag; *added
  Dec 2 after Qodo local review finding d78dd321*); with none, the range is the whole history and the current version is `0.0.0`.
- `renderMarkdown()` starts with the fixed heading `## Unreleased`. A release has its tag as
  the title, so the release body leaves that one heading out and is otherwise the product's
  output byte for byte. The script checks that the heading is there before it removes it.
- `scripts/build-site.ts` already has the checks a published history needs (ends with a
  terminator, no malformed record, every record a commit, starts at the given commit). They
  are moved into one exported function in `scripts/history.ts` and used by both scripts,
  unchanged.
- Permissions. The repository default for the workflow token is read. Creating a release needs
  `contents: write`. As in `pages.yml`, the job that runs code from the repository has
  `contents: read`, and a second job with `contents: write` checks nothing out and runs no
  repository code: it gets the notes as a job output and calls `gh release create`.
  No new action is needed, so no new pin.
- The notes travel between the jobs as one base64 line in a job output (limit 1 MB; the notes
  of the whole history are 17 KB).
- A tag can point at any commit. The workflow refuses a tag whose commit is not on `main`:
  a release is made only from history that went through the gates.
- A workflow started by a tag push cannot be tried before the merge without making a real tag.
  Its first run is the first release. Everything it does is fail-closed: on any refusal there
  is no release. A rerun reads the same commit again, so it helps only when the reason was
  outside that commit; otherwise the fix is a new commit and a tag on it. *(Corrected Dec 2
  after Qodo local review finding db51671c; the first version said a rerun on the same tag
  would pick up a fix.)*
- What changed in the ticket: "CHANGELOG on tag" became "GitHub Release on tag"; the version
  check was added (the first draft only wrote notes); `render --title` in the product was
  considered for the heading and left out as a product change of its own.

**Acceptance criteria.**

1. `scripts/release.ts`: `git log <format> <range> | node scripts/release.ts --tag <vX.Y.Z>
   --current <x.y.z> --commit <sha> --package-version <x.y.z> --repo-url <url> --out <file>`.
   Exit 0: the notes are written to `<file>`. Exit 1: refused, one line on stderr, nothing
   written. Exit 2: usage. Every option exactly once; values matched as received (rule 6).
2. It refuses when: the tag is not `v` and three numbers without leading zeros; the stream is
   not a whole history in the sense of `build-site` (same checks, shared code) or does not
   start at `--commit`; `tracenotes` computes no bump for the range; the version it computes
   from `--current` is not the tag's; `--package-version` is not the tag's. The message for a
   wrong tag names both versions and the rule.
3. The notes file is: one line with the version, the version before, the rule's id and its
   description and the number of triggering commits; the output of `renderMarkdown()` for the
   range and repository URL without its first heading (its last line already has the
   counts); one closing line that says tracenotes wrote it. Deterministic, no time.
4. `.github/workflows/release.yml` runs on a push of a tag `v*.*.*`. Job `notes`
   (`contents: read`): full checkout without credentials; its first step, before the checkout, lists the tags that have a release (the only step with
   the read-only token); refuses a shallow history; refuses a tag that has a release already;
   refuses a tag whose commit is not on the first-parent line of `origin/main` *(tightened Dec 2 after PR 51 review finding 641219c0; it said "not an ancestor")*; finds the previous release; runs
   the script; passes the notes on as a base64 job output. Job `release` (`contents: write`):
   no checkout, no repository code; it asks GitHub which commit the tag points at now and stops
   if it is not the commit the notes were made for *(added Dec 2 after Qodo local review
   finding be593d49)*; then `gh release create <tag> --verify-tag --title <tag> --notes-file
   <notes>`. No expression is written into a script; values reach the scripts
   through `env`. Actions are pinned; the checkout keeps no credential.
5. Tests, red first: the script (accepts; each refusal; the notes text; usage; an existing
   file is not written over), the shared history check still refusing what it refused, the workflow's
   text (trigger, permissions per job, no checkout in the release job, no expression in a
   script), and the `notes` job's script on real repositories built by the test (no tag
   before, a tag before, a tag not on main, a tag that is not the computed version), skipped
   on Windows like the commit gate's.
6. `AGENTS.md` and `FACTORY.md` describe the release: who tags (the human), what decides the
   number (tracenotes), what a refusal means. `README.md` lists it under where the factory
   runs on its own product. `BACKLOG.md` row updated.
7. `npm run check` passes; the pin, credential and source hygiene tests pass.
8. After the merge the human tags `v0.1.0` on `main`; the run is green and the release exists
   with the notes. Evidence under `evidence/day21/t025/`.

**Out of scope.** `CHANGELOG.md` in the repository; publishing to npm; pre-release versions
(T-021); a `--title` or tag-range option in the product; moving or deleting a tag; a release
from a branch; changing `package.json`'s version automatically.

**Verification.** `node --test tests/release.test.ts tests/build-site.test.ts`; `npm run check`;
by hand, the script on the whole history with `--tag v0.1.0 --current 0.0.0` (exit 0) and with
`--tag v0.2.0` (exit 1, names 0.1.0). After the merge: the tag, the run, `gh release view v0.1.0`.
