# T-046: the loose ends of the final run

**Goal.** Close the small things the final run left open and said so: the page names the
latest release; the page is checked at a phone width; the bot stops writing an issue number
where the tool reads a pull request number; one place tells how the tool became part of its
own factory; the README answers the questions two fresh sessions still had.

**Why.** Each item is written down as open in `journal/day-21.md` or in a fresh-session
report. The page item is the one left from the human's list for T-044 ("a version badge
linking to the v0.1.0 release"), which became a plain link to the releases page because no
release existed then.

**Investigation.** Done Dec 2 on `main` at `d70ffc9`.

- **The badge.** `scripts/build-site.ts` takes `--commit`, `--repo-url`, `--out` and knows
  nothing about releases. `pages.yml` runs on a push to `main` with `contents: read`; its build
  job checks the repository out and runs the script. A release is made by `release.yml` with
  the workflow's own token, and events made with that token start no workflow, so the page
  cannot be rebuilt by a release: it will name the release that existed at its last build.
  That is said on the page. Which tag counts as released is already decided in `release.yml`:
  a version tag with a GitHub Release. The same list can be read in `pages.yml` in a first
  step, before the checkout, the only step with the token, as `release.yml` does it. The tag
  shown is the nearest version tag on the first-parent line of the built commit that is in
  that list; with none, the page has no badge. *(Corrected after Qodo local review finding
  cc712630: the first version looked at the nearest tag only, so a refused tag would have
  hidden an older release.)* Checked by hand: for `d70ffc9` that tag
  is `v0.1.0` and it has a release.
- **The phone width.** T-044 could not verify it: headless Edge does not open a window
  narrower than 500 pixels. A wrapper page with a 375-pixel `<iframe>` showing the built
  `index.html` can be captured. The page's policy is in a `<meta>` element, which cannot
  forbid framing.
- **The bot's subject.** `agent-ticket.yml`, step 5 of the prompt, tells the bot to end its
  subject with the issue reference, example `(#4)`. tracenotes reads a trailing `(#n)` as the
  pull request number (`src/commit.ts`, squash-merge subjects), so the published notes link the
  T-040 fix to `pull/52`, which is the issue; the pull request was 56. The fault is the
  instruction, not the tool: a subject cannot say which kind of number it carries. No test
  reads the prompt.
- **The story.** The four places the factory runs the tool are listed in `README.md` and on
  the page. Nowhere says in what order they came or that two of them are two days old.
- **The README.** Left open by the fresh sessions: no example for `group`, `--config`,
  `--repo-url`, `--format json`; the `## Unreleased` heading of the notes is not explained;
  `--help` writes `tracenotes <command>`.

**Acceptance criteria.**

1. `scripts/build-site.ts` takes an optional `--release <tag>`. A value that is not
   `v<major>.<minor>.<patch>` is refused: exit 1, nothing written. With it, `index.html` has
   one line naming the tag, linked to `<repository>/releases/tag/<tag>`, saying it was the
   latest release when the page was built and that tracenotes decided its number and notes.
   Without it, the option adds nothing to the page: no line and no style rule. *(Reworded Dec 2,
   before any review: it said "as before, byte for byte", which the fix of criterion 4 cannot
   keep. Before that fix, a build without the option was compared with the live page and was
   identical.)* `notes.json`, `notes.md` and `build.json`
   never change with the option.
2. `pages.yml`: a first step, before the checkout, lists the version tags that have a
   published release (the only step with a token; a failed request fails the run). The build
   step passes `--release` with the nearest tag on the first-parent line of the built commit
   that is a plain `v<major>.<minor>.<patch>` and in the list, and nothing when there is none.
   A tag the script would refuse, or one without a release, is passed over and never stops the
   deployment (findings e15d893f and cc712630 of the Qodo local reviews). Workflow permissions stay
   `contents: read`.
3. Tests, red first, for criterion 1; text tests for criterion 2 (the token is in one step,
   that step is before the checkout, the build step passes the option only from the list).
4. The built page is captured at 375 pixels wide, light, and looked at: nothing overflows
   sideways. The picture is under `evidence/day21/t046/`. A fault found there is fixed here.
5. `agent-ticket.yml`: the bot ends its subject with the ticket id, `(T-NNN)`, and puts
   `Refs #<issue>` in the body; the prompt says why.
6. `FACTORY.md` has a short section on how the tool became part of the factory, in order,
   with tickets, and says which parts are new.
7. `README.md`: one example each for `--format json` with `--repo-url` and for `--config`; a
   sentence on the `## Unreleased` heading; a sentence that `--help` writes `tracenotes` for
   `node src/cli.ts`.
8. `npm run check` passes.

**Out of scope.** Rebuilding the page when a release is made; a count of unreleased commits or
the next version on the page; repairing the published link of commit `23c9e76` (its subject is
history); any change to the tool's reading of `(#n)`.

**Verification.** `node --test tests/build-site.test.ts` red, then green; `npm run check`; the
page built from the real history with `--release v0.1.0`, captured wide and at 375 pixels.
After the merge: the Pages run is green and the live page names `v0.1.0`.
