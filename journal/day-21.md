# Final 3 days — Nov 30 to Dec 2 — Finalize your software factory

Brief: https://github.com/orgs/qodo-hackathon/discussions/23. One thread for the last three
days. Run the factory on a fresh, small ticket from request to review and keep the ticket and
the reviewed pull request; write down every decision the factory could not make. Update the
README, then let someone else or a fresh agent session follow it from a clean checkout. Post the
final submission. Deadline: midnight Pacific at the end of Dec 2. (The plan had three days:
"Step away from the factory", "Make it reproducible", "Submit your factory". The thread is
canonical.)

Status: done. Final submission posted in the thread (Dec 2):
https://github.com/orgs/qodo-hackathon/discussions/23#discussioncomment-20075854

## A question before the last ticket

The human asked, before anything was built: the whole idea was that tracenotes becomes part of
the factory, right?

It was. The project note from Nov 4 says the reason for choosing tracenotes: by week 4 the
factory uses its own product to describe its own releases. On Dec 1 that was half true:

- The factory **published** with it (Day 20: its own release notes on every push to `main`) and
  **audited** with it (Day 13: the `release-notes-audit` skill).
- No **decision** depended on it. `AGENTS.md` has said since Day 2 that commit messages follow
  Conventional Commits, and the `check` command was built on Day 12 to check exactly that, but
  no workflow ran it.

Decision (human, Dec 1): make tracenotes part of the factory first, then run the last ticket
through the factory that includes it.

## T-042: tracenotes checks the commits of every pull request

Issue #45. The investigation ran the command the ticket describes on the history that exists
(`evidence/day21/t042/01-history-check.txt`):

- `checked 127: 87 passed, 12 failed, 28 skipped, 0 malformed`. Twelve commits on `main` break
  the rule. All twelve are the human's; every bot commit and every agent session commit passes.
- Of the 28 pull requests merged with a merge commit, 4 would have failed the gate (#21, #36,
  #38, #42). The other 8 failing commits were pushed to `main` directly.
- So the scope became: pull requests only, inside the existing required job (no change to
  branch protection), blocking. A red commit check can only be fixed by rewording the commit,
  which is the human's to do; agents never amend or force-push.

Built on branch `t-042-commit-check-gate`: one step at the end of the `check` job (pull request
events, Linux leg), `fetch-depth: 0` on the checkout, `tests/commit-gate.test.ts` (red first,
`02-tests-red.txt`), the rule in `AGENTS.md`, gate 5a and a known gap in `FACTORY.md`, a
paragraph in `README.md`. The first version changed nothing in `src/`; the review below found
that the product was not ready to be a gate, and it got one new option.

By hand, the gate's own command on pull request #38's range exits 1 and names `8e15dc9`
"Fixing Arnica findings" (`03-gate-on-pr38.txt`).

### Qodo local review (gate 3)

Three deep reviews of the uncommitted change, issue #45 as the ticket
(`evidence/day21/t042/local-review-1.json` to `-3.json`).

| Review | Finding | Level | What it said | Outcome |
|---|---|---|---|---|
| 1 | 28431eb9 | High | `check` tells a merge commit by its message. An ordinary commit titled "Merge feature branch" would pass the gate unread. | Valid, and a hole in the product, not in the workflow. The product got `check --no-merge-skip`; the step lets git leave the real merges out (`--no-merges`) and checks every commit it is given. Resolved in review 2. |
| 1 | 12ee2774 | Low | A pull request with no commit of its own ended in a usage error, red. | Fixed with the High: an empty range is green and says "no commits to check". Resolved in review 2. |
| 1 | e2481b4b | Medium | A pull request retargeted to another base without a push keeps its old result. | **Open, waiting for the human.** True of every required check here (they are tied to the head commit). Rerunning on `edited` would rerun the jobs on every title or body edit, which `check.yml` avoids on purpose. Recorded as a known gap. |
| 2 | e821e7a8 | Medium | The six script tests had no recorded failing run. | Valid. Recorded against `check.yml` as on `main`: 11 of 12 fail (`06-script-tests-red-on-main.txt`). Resolved in review 3. |
| 2 | f37ac81f | Medium | The tests' git calls inherit `GIT_DIR` and friends; run from a hook they would commit into the developer's repository. | Valid. The helpers pass an environment without `GIT_` variables; a test proves it (red first, `07-tests-red-review-2.txt`). Resolved in review 3. |
| 3 | none new | | Four resolved, e2481b4b still listed. | |

The reviewer's comment after review 1 changed the design: take the range from the merge commit
GitHub checks out (`HEAD^1..HEAD^2`), not from the event payload. The step no longer needs any
value from the event.

Tests: `npm run check` on Windows, 427 tests, 424 pass, 3 skipped. The script tests are skipped
on Windows and run on Linux, where the step runs. Docker was not running, so their only run so
far is through Git Bash with the platform check overridden for that run: 13 of 13
(`05-gate-tests-git-bash.txt`). The first real Linux run is `check (ubuntu-latest)` on the pull
request.

Quality gate on the uncommitted change: **NOT MET** until the human decides e2481b4b. Two fix
rounds used of three.

### Pull request

PR 46, https://github.com/UBayouski/tracenotes/pull/46, opened by the human with commit `2751884`.
The human opened it without ruling on e2481b4b; taken as the go-ahead with that finding left
open as a known gap, as on PRs 36 and 38.

`ticket-link` was red on that commit, as designed (backlog row `planned`); the agent set the row
to `done (PR 46)`. The same commit removes `05-gate-tests-linux.txt`, which held only Docker's
"cannot connect" message from the attempt that did not run.

Prediction, written before the Qodo review of the pull request: no "Qodo approved" label even
on a clean review (the change touches `.github/workflows/**`, inside the approval guard).

At `65a6e2a` (agent commit, backlog row):

- **The gate checked its own pull request.** The step "tracenotes checks the commits of this
  pull request" ran in `check (ubuntu-latest)` and printed
  `checked 2: 2 passed, 0 failed, 0 skipped, 0 malformed` (`evidence/day21/pr46/01-commit-check-step.log`).
  Criterion 7 is met.
- **First real Linux run of the script tests:** all seven pass on `ubuntu-latest`
  (`02-script-tests-ubuntu.log`). `check` on Windows is green too.
- `ticket-link` is still red, and this time not by design: the pull request body repeats the
  title and has no closing keyword, so GitHub lists no issue this pull request closes. The body
  is the human's to fix (`Closes #45`); editing it reruns the check.
- Qodo review 1 (run 2260713, standard, complete at `65a6e2a`;
  `evidence/day21/pr46/review-1-extended.json`): two findings, no label.

| Finding | Level | What it said | State |
|---|---|---|---|
| b7394c5f | Medium | A pull request retargeted to another base without a push keeps its old check result. | The same point as e2481b4b from the local reviews. The agent recommended dismissing it as a documented gap. **The human chose to fix it in this pull request.** |
| 6d3e3bd8 | Low | The pull request controls the workflow and the checker it is checked by, so an author can weaken both. | Known since Day 10 (282b3a84, dismissed then as intentional): the approval guard sends such a change to a person. Reported, unchanged. |

Quality gate on the pull request at `65a6e2a`: **NOT MET**: one Medium waits for the human's
decision, and `ticket-link` is red.

The human's answer was "do both". The body was the clear half: with that go the agent set it to
`Closes #45`, and GitHub now lists issue 45 as closed by the pull request. The finding was not
clear (dismiss and fix cannot both happen), so the agent asked once more instead of taking its
own recommendation. Answer: fix in this pull request.

Fix round 1 for b7394c5f, test first (`evidence/day21/pr46/03-tests-red-b7394c5f.txt`, 3 of 9
fail):

- `check.yml` listens to `edited` as well. GitHub sends a change of the base branch as
  `edited` with `changes.base` set.
- The job has a condition: of the edits, only a change of the base runs it.
- An edit of the title or body starts a run whose job is skipped. It gets a concurrency group
  of its own (`-edit`), or it would cancel the run of the last push.

What the tests cannot show: they read the workflow file; GitHub's expression evaluation and
what a skipped matrix job reports are only visible on a real edit.

At `321419e` (agent commit, fix round 1): all three required checks green; the commit check
printed `checked 3: 3 passed` (`08-commit-check-step-321419e.log`). Qodo review 2 (run 2261313, standard, complete at `321419e`;
`review-2-extended.json`):

| Finding | Level | What it said | State |
|---|---|---|---|
| b7394c5f | Medium | Retargeted pull requests keep stale checks. | Marked implemented by Qodo. |
| 124b698b | High, new | The job condition skips the matrix before its two checks exist. After an edit of the title or body the pull request can wait for checks that run will never report. | **Valid. The agent thought it was not.** |
| 6d3e3bd8 | Low | As before. | Reported, unchanged. |

The agent expected 124b698b to be wrong: the green results of the last push stay on the commit,
and branch protection reads the latest result per name. It said so to the human and asked how to
settle it; the human chose one real edit of the body as the test
(`evidence/day21/pr46/05-body-edit-test.txt`):

- Before the edit: three required checks green, merge state `CLEAN`.
- The edit started a `Check` run with one skipped job named `check (${{ matrix.os }})`,
  the name before the matrix is filled in.
- After the edit: the same three required checks still green on the commit, rollup `SUCCESS`,
  and merge state `BLOCKED`. Ten minutes later still `BLOCKED`.

So the finding is right and the first fix would have locked every pull request whose title or
body is edited after its last push, this one included. The reviewer read GitHub's behaviour
correctly; the agent reasoned from the API's view of check runs and was wrong.

Fix round 2, test first (`06-tests-red-124b698b.txt`, 2 of 9 fail): the job condition and the
second concurrency group are gone. `check.yml` reruns on every edit of a pull request. An edit
of the title costs one more run of about 40 seconds; a retarget gets the run it needs. The
reason `ticket-link` was a separate workflow (edits should not rerun the test jobs) no longer
holds, and the comments in both workflow files say so.

At `289f712` (agent commit, fix round 2): `check (ubuntu-latest)`, `check (windows-latest)`
and `ticket-link` green, merge state `CLEAN`. Qodo review 3 (complete at `289f712`;
`review-3-extended.json`): no new finding; b7394c5f and 124b698b marked implemented; 6d3e3bd8
(Low) reported, unchanged. No "Qodo approved" label, as predicted.

Quality gate on the pull request: **MET** at `289f712`. Two fix rounds used of three. Not seen
on GitHub: a retarget itself (this pull request has no other base to go to), and an edit of the
body after this fix. Both now take the same path as a push, which is the path that works.

Before merging, the human asked for the Low to be dismissed too ("dismiss first"). The agent
recorded 6d3e3bd8 in Qodo as `intentional`, with the Day 10 reason: the approval guard sends a
change to the workflows or scripts to a person, and the unguarded checker under `src/` is a
listed known gap. Qodo's answer: `dismissed`, and `reconciled: false` for the merge-policy
effect, which this repository does not rely on. State after it:
`evidence/day21/pr46/review-4-after-dismissal.json` (two implemented, one dismissed). Merge
state still `CLEAN` at `1456041`.

## Before the fresh ticket: two more pieces

After PR 46 was merged (`e12ce8f`) the human asked what was still missing for the idea, and
whether the release ticket (T-025) was crucial. The agent's answer: of the four roles the
product can have in its factory (gate, published output, audit, release) three exist, the
release is missing, and the published page works but shows only links. Decision (human, Dec 2):
do both before the fresh ticket, so that T-040 runs through the finished factory.

### T-043: the published page shows the release notes

Issue #47. Investigation in the ticket. The page is built from `notesDocument()`, the data
`notes.json` and `notes.md` are printed from, so it cannot disagree with them. T-041 had kept
all history text out of the page on purpose; this ticket replaces that with escaping:

- every value goes through one function: the five HTML characters as references, control
  characters and direction marks as visible `\uXXXX` text;
- no script, nothing loaded; a Content-Security-Policy with the hash of the one style sheet.

Red first: 7 of 27 fail (`evidence/day21/t043/01-tests-red.txt`). One assertion in the agent's
own new test was wrong twice (it counted `href=` inside escaped text) and was corrected; the
code under test did not change for it. `npm run check`: 438 tests, 435 pass, 3 skipped
(`02-check-green.txt`). Built from the real history at `e12ce8f`: `notes.json`, `notes.md`
and `build.json` are byte-identical to the live files; the page in light and dark:
`03-page-light.png`, `04-page-dark.png`. No phone screenshot: headless Edge does not go below
a 500 pixel window, so the picture it made was cut off and proved nothing.

Qodo local review (gate 3), three deep reviews, issue #47 as the ticket
(`evidence/day21/t043/local-review-1.json` to `-3.json`):

| Review | Finding | Level | What it said | Outcome |
|---|---|---|---|---|
| 1 | 6af39f5c | Medium | The evidence the ticket names is not in the branch. | The directory was not among the reviewed paths. Included in review 2; resolved. |
| 1 | 020dac1c | Medium | The tests build characters with `String.fromCharCode`; the project rule says `fromCodePoint`. | Valid. Changed in the tests and the script; the escaping reads by code point. Resolved. |
| 1 | 6cceaf42 | Medium | A zero width space in a subject reaches the page unseen. | Valid. The page now shows every character the source hygiene check calls invisible, the ordinary space left out, and a lone surrogate. Red first (`06-tests-red-review-1.txt`). Resolved. |
| 1 | 0ab101b1 | Medium | A wrapped breaking note shows literal `\u000a`. | Valid. Lines are split and joined with `<br>`. Resolved. |
| 2 | fba75d7d | Medium | The line breaks of a breaking note are now line breaks, not `\uXXXX` text as criterion 3 says. | It asks for the opposite of 0ab101b1. The agent's view: the fix is right and criterion 3 was worded too widely. The agent does not edit a ticket so that the code passes, so it asked. **Human: keep the line breaks.** The ticket now says so (criteria 1 and 3). Qodo refused the dismissal as stale (the ticket had changed); review 3, against the amended ticket, no longer lists it. |
| 3 | none | | No finding introduced, none still open (`local-review-3.json`). | |
| 2 | 491cd907 | Low | A subject that spells out `\u202e` looks the same as one that holds the character. | Reported. True; the page cannot tell them apart without escaping every backslash. |

`npm run check`: 441 tests, 438 pass, 3 skipped (`07-check-green-review-1.txt`). The page built
from the real history has no visible escape in it. One fix round used of three.

Quality gate on the uncommitted change: **MET** after the human's decision on fba75d7d: no open
High or Medium; one Low reported.

PR 49, https://github.com/UBayouski/tracenotes/pull/49, opened by the human with commit `6a4a4b8`
(body `Closes #47`). Before it, the human asked whether to push the branch to `main` directly;
the agent said no: branch protection does not bind an administrator here, so the push would
have skipped the commit check, `ticket-link` and the Qodo review, and published the page at
once. `ticket-link` is red on the first commit as designed; the agent set the backlog row to
`done (PR 49)`. Prediction: no "Qodo approved" label (`scripts/**` is inside the approval guard).

At `92d5d43` (agent commit, backlog row): three checks green; the commit check printed
`checked 2: 2 passed`. Qodo review 1 of the pull request (complete at `92d5d43`;
`evidence/day21/pr49/review-1-extended.json`):

| Finding | Level | What it said | State |
|---|---|---|---|
| 76a5f9ca | Medium, new | The blank braille pattern (U+2800) and the replacement character (U+FFFD) pass unescaped; the source hygiene check lists both. | Valid: the agent copied the classes of that check and missed the two it names one by one. Added, red first (`02-tests-red-76a5f9ca.txt`). |
| fba75d7d | Medium | Line breaks of a breaking note. | Carried over from the local review; Qodo marks it implemented. Decided by the human before the pull request. |
| 491cd907 | Low | Typed escape text looks like a hidden character. | Reported, unchanged. |

Three local reviews did not find 76a5f9ca; the review of the pull request did.

At `13d7c3b` (agent commit, the fix): three checks green, merge state `CLEAN`; Qodo review 2
complete at that head, 76a5f9ca and fba75d7d implemented
(`evidence/day21/pr49/review-2-extended.json`). The human asked for the Low to be dismissed
before merging; 491cd907 is recorded as `intentional` (`review-3-after-dismissal.json`).
Quality gate on the pull request: **MET**, one fix round of three. Merged by the human as
`a9e04e5`.

After the merge: the Pages run for `a9e04e5` is green, `build.json` names that commit, and the
live page shows 107 entries, the number `notes.json` counts as shown
(`evidence/day21/t043/05-live-page.png`, `08-live-after-merge.txt`).

### T-025: tracenotes decides the version and writes the notes of its own release

Issue #48. The backlog row from Nov 4 said "CHANGELOG on tag". The investigation changed it:

- No workflow here may commit to `main`, so no `CHANGELOG.md`. A GitHub Release needs no commit.
- The first draft only wrote notes. The ticket adds the part that makes the product a gate
  again: the tag must be the version `tracenotes version` computes from the commits since the
  previous version tag. From the whole history and `0.0.0` it computes `0.1.0`, the number
  `package.json` has had since Day 1.
- Two jobs, as in `pages.yml`: `notes` reads the repository and has no token; `release` has
  `contents: write`, checks nothing out and runs no repository code. The notes cross as one
  base64 line in a job output, so no new action and no new pin.

Built on branch `t-025-release-on-tag`: `scripts/release.ts`, `scripts/history.ts` (the
history checks of the site build, moved so both use them; `tests/build-site.test.ts` passes
unchanged), `.github/workflows/release.yml`, `tests/release.test.ts`, the release rule in
`AGENTS.md`, a gate row, a diagram branch and a known gap in `FACTORY.md`, a sentence in
`README.md`.

- Red first: the test file could not load without the script (`evidence/day21/t025/01-tests-red.txt`).
  Three expectations in the agent's own tests were wrong and were corrected against the output
  (an option given twice, the word "feat" inside the text of the fix rule, how JSON shows a
  line break); the code did not change for them.
- `npm run check` on Windows: 459 tests, 456 pass, 3 skipped (`03-check-green.txt`). The five
  tests that run the job's script in real repositories are skipped on Windows; through Git
  Bash with the platform check overridden: 23 of 23 (`02-tests-git-bash.txt`). Their first real
  Linux run is `check (ubuntu-latest)` on the pull request.
- By hand on the real history at `a9e04e5` (`04-by-hand.txt`): `--tag v0.1.0` exits 0 and the
  notes start "Version 0.1.0, after 0.0.0. Rule `feat`"; `--tag v0.2.0` exits 1 with "tag
  v0.2.0 is not the version tracenotes computes from 0.0.0: 0.1.0 (rule feat)".
- Not verified, and not verifiable before the merge: the workflow itself. A tag push is its
  only trigger, so its first run is the first release. Every refusal in it leaves no release.
Qodo local review (gate 3), issue #48 as the ticket (`evidence/day21/t025/local-review-1.json`
to `-4.json`). Nine findings and one reviewer comment in three reviews, every one valid:

| Review | Finding | Level | What it said | Outcome |
|---|---|---|---|---|
| 1 | 27adf087 | Medium | "Previous release" was the highest version tag anywhere in the history; a tag merged in from a side branch sets the wrong range. | Now the nearest version tag on the first-parent line. Two tests on real repositories. Resolved. |
| 1 | be593d49 | Medium | A tag moved between the two jobs gets notes made for another commit. | The release job asks GitHub which commit the tag points at and stops if it changed. Resolved. |
| 1 | 9b85b5c2 | Medium | A write that fails half-way leaves a file that blocks a retry. | The file is removed. Resolved (and see 29bcf32d). |
| 1 | 3861776a | Medium | The pre-tag command in `AGENTS.md` had no form for the first release. | Added. Resolved. |
| 1 | f9b33850 | Low | A shallow clone and a missing tag stopped the step without a word. | Both print an error line. Resolved. |
| 2 | 29bcf32d | Medium | The new clean-up could remove a file this run did not make. | The path is taken with an exclusive open first; only then is the file this run's. Resolved. |
| 2 | d78dd321 | Medium | A refused tag becomes the "previous release" and blocks every later one. | Only a version tag that has a GitHub Release counts. The first step of the notes job lists them, before the checkout, and is the only step with the read-only token. Resolved. |
| 2 | comment | | "I couldn't verify whether GitHub accepts `tags/<name>` in the release job's request." | **It does not, for an annotated tag** (422). Asked on two public repositories (`06-tag-api.txt`); `commits/refs/tags/<name>` works for both kinds. Without the reviewer's doubt the first release would have failed, or passed only because the tag happened to be lightweight. |
| 3 | db51671c | Medium | The documents said a rerun on the same tag picks up a fix. It reads the same commit again. | Corrected in `FACTORY.md`, `AGENTS.md` and the ticket. |
| 3 | 2c8928b6 | Low | A failed close after a complete write leaves the file. | Removed like a failed write; test. |

Red runs for each round: `05-tests-red-review-1.txt` (7 of 28), `07-tests-red-review-2.txt`
(6 of 32), `08-tests-red-review-3.txt` (1 of 23 on Windows). After round 3: `npm run check`
464 tests, 461 pass, 3 skipped; the script tests through Git Bash 33 of 33.

Review 4: nothing introduced, nothing open (`local-review-4.json`). Quality gate on the
uncommitted change: **MET**.

Three fix rounds used of three. The agent wrote the workflow in one pass and the reviews found
a real fault in it three times in a row; none of them would have shown before the first tag.

PR 51, https://github.com/UBayouski/tracenotes/pull/51, opened by the human (body `Closes #48`).
`ticket-link` is red on the first commit as designed; the agent set the backlog row to
`done (PR 51)`. Prediction: no "Qodo approved" label (workflows and scripts are inside the
approval guard).

Checks at `de1754c`: `check (ubuntu-latest)`, `check (windows-latest)` and `ticket-link`
green. The workflow script's tests ran on real Linux for the first time and passed; the commit
gate printed `checked 2: 2 passed`. No "Qodo approved" label, as predicted.

Qodo PR review at `de1754c` (`evidence/day21/pr51/review-1-extended.json`): seven findings,
all Medium, after four clean-ending local reviews of the same files.

| Finding | What it said | Outcome |
|---|---|---|
| 1b00b7e8 | A rejected `--repo-url` is quoted in the error, and a URL can carry a token. | The command checks the URL first and prints what it expects, nothing of the value. Test. |
| ecffb05e | The notes give a count of triggering commits, not the commits (project rule 3). | The lead names every triggering commit, linked. Test. |
| 641219c0 | A tag on a commit that came in through a merged branch gets a release, and the next release never finds it. | Only a commit on the first-parent line of main is released. Test on a real repository. The ticket's criterion was tightened to match and says so. |
| ed5d4466 | `$(node -p ...)` drops line breaks, so a version `"0.1.0
"` equals the tag. | The version is passed exactly as written. Test on a real repository. |
| 360fcd5d | After a failed close the descriptor may still be open; on Windows the file then cannot be removed. | The descriptor is closed again before the removal, whichever step failed. No new test: the failure cannot be made on demand; the existing close test still passes. |
| 9d83b38a | The command's boundary is not tested in `tests/cli.test.ts`. | Two child-process cases added (usage errors, empty stdin), in `tests/release.test.ts` next to the script's other tests, as for `scripts/build-site.ts`. Whether that answers the rule is the human's ruling. |
| 3a67374a | Between the tag check and `gh release create` the tag can still be moved. | Open: no command binds a release to a commit for an existing tag. The human's ruling. |

Red first: `evidence/day21/pr51/02-tests-red-review-1.txt` (7 of 38 through Git Bash). After:
`03-check-green.txt`.

The fix commit `aafed6b` was red on Linux only (`evidence/day21/pr51/04-linux-red.txt`): the new
first-parent check piped `git rev-list` into `grep -q`. grep stops at the first match, git is
ended by the closed pipe, and under `pipefail` that reads as "not on main". Git Bash on Windows
did not show it. The list now goes through a file. Caught by the Linux job before any tag: the
same fault in the real run would have refused the first release.

Qodo at `2b6a709` (`review-3-extended.json`): six of seven implemented, 9d83b38a among them, so
the child-process cases in `tests/release.test.ts` answered the rule. 3a67374a stayed open. The
human ruled "dismiss": a known gap, only the owner pushes tags, `FACTORY.md` lists it. Dismissed
as intentional with that explanation (`review-4-after-dismissal.json`).

PR 51 merged by the human (`b2c72a3`).

## T-044: the page explains the product at a glance

Asked by the human after seeing the live page: make it look like something, and sell the idea
better. Ticket `tickets/T-044-page-at-a-glance.md`, issue #50. Two changes to the request after
the investigation: a link to the releases page, not a version badge (the page is built before
a tag is pushed and would lag one release); and the minor sections folded, because `docs` (47)
and `Unclassified` (12) took most of the page.

Built: four tiles, an accent for Breaking changes, Features and Bug fixes (class chosen by
comparing the title, never made from it), every other section a closed `<details>`, a
three-step strip, a releases link. No script; the policy is unchanged apart from the style
hash. Tests red first (`evidence/day21/t044/01-tests-red.txt`, 7 failing), then
`02-check-green.txt`. One T-043 assertion changed: the counts sentence became tiles. Two of my
own new expectations were wrong (a breaking feature is shown once, not twice) and were
corrected, not the code. `notes.json`, `notes.md` and `build.json` built from `a9e04e5` are
byte-identical to the live files. Screenshots: `03-page-light.png`, `04-page-dark-full.png`.
Not verified: a phone width (headless Edge does not go below 500px).

Qodo local review, issue #50 as the ticket (`evidence/day21/t044/local-review-1.json`, `-2.json`):

| Review | Finding | Level | What it said | Outcome |
|---|---|---|---|---|
| 1 | e6e00a62 | Medium | The page says merge commits are the ignored ones; the product ignores any commit whose message starts with "Merge ". | The page says exactly that. Test red first (`05-tests-red-review-1.txt`). Resolved. |
| 1, 2 | d41cec41 | Medium | No screenshots in the diff. | They are in `evidence/day21/t044/` (retaken after the wording fix); the reviewer does not see image files in a local diff. Open locally; to be read again on the pull request. |
| 2 | e738a587 | High | The backlog row says `planned`, so `ticket-link` will fail. | True and by design: the row can only name the pull request once it has a number. The agent sets it right after the human opens the PR. |

No open finding is about the code. One fix round used.

PR 53, https://github.com/UBayouski/tracenotes/pull/53, opened by the human (body `Closes #50`).
The agent set the backlog row to `done (PR 53)`.

Checks at `0f7cb42` green. Qodo PR review at that head (`evidence/day21/pr53/review-1-extended.json`):
the screenshots finding is implemented; one new Medium.

| Finding | What it said | Outcome |
|---|---|---|
| 27edc7e4 | In the red run the tiles test failed on my wrong `shown` count, before it reached the markup assertion; the tile markup was never seen failing. | Right. The final tests were run against `scripts/build-site.ts` of main: 8 fail, the tiles test on its markup assertion (`evidence/day21/pr53/02-tests-red-against-main.txt`). The code is unchanged. |

Qodo kept 27edc7e4 pending after the evidence was added. The human ruled "dismiss"; dismissed as
intentional with the evidence file as the explanation (`evidence/day21/pr53/review-2-after-dismissal.json`).

### The first release

With PR 51 merged the human asked tracenotes for the number and pushed `v0.1.0` on `b2c72a3`.
The release workflow ran for the first time, both jobs green in 18 seconds
(`evidence/day21/t025/10-release-run.txt`), and the release is public:
https://github.com/UBayouski/tracenotes/releases/tag/v0.1.0. Its body starts "Version 0.1.0,
after 0.0.0. Rule `feat`" and names the 16 commits that triggered it
(`09-release-v0.1.0.txt`). A workflow that three local reviews, one PR review and one red Linux
run had each found a real fault in worked on its first real run.

## The fresh ticket

T-040, the label lane: the lane where the human does least. Ticket
`tickets/T-040-whitespace-record-malformed.md`, issue #52. The fault was found on Day 19 and
left open: a record of the git log stream that holds only whitespace disappeared without a
trace, against the reader's own first promise.

What happened, with who did it:

| Step | Who | What |
|---|---|---|
| Ticket with Investigation | agent, in the session | The fault reproduced through the CLI (`evidence/day21/t040/01-investigation.txt`). Corrected once before the issue existed: the first version said no test of the site build changes; one does, and one of the release script. |
| Issue #52 | agent, after the human's "go" | `gh issue create` from the ticket file. |
| Label `ready-for-agent` | agent, after the human's "go for label" | Added Dec 2, 08:42 UTC. The human had held it back until PR 51 was merged, because the ticket changes a message a test of PR 51 pins. |
| Guard | workflow | The issue has an Investigation section; the run started. |
| Implementation | bot (`agent-ticket.yml`) | 2 min 58 s. One commit, `23c9e76`, `fix(gitlog): report a whitespace-only record as malformed (#52)`, on `agent/issue-52-t-040-the-git-log-reader`: `src/gitlog.ts`, three test files, the hand-run output under `evidence/day21/t040/02-after.txt`. Its report on the issue goes through the seven criteria one by one and names two decisions the ticket left open (what `raw` holds for a blank record; that the reader now reports the case before the scripts' own count does). It did not write the journal and said so. |
| Pull request | agent, asked by the human | PR 56, https://github.com/UBayouski/tracenotes/pull/56, body `Closes #52`, opened with the command the human gave. |
| Checks on `23c9e76` | workflows | Both `check` jobs green; the commit gate read the bot's commit and passed it. `ticket-link` red, as designed: the backlog row said `planned`. |
| Qodo review | Qodo | Complete at `23c9e76`: 0 bugs, 0 rule violations, 0 requirement gaps. Label "Qodo approved" added, as predicted for a change outside the approval guard (`evidence/day21/pr56/review-1-extended.json`). |
| Backlog row and ticket file | bot, after an `@claude` comment the human chose over a session commit | 32 s, commit `45d3afc`, `docs(backlog): T-040 done (PR 56)`: the row and `tickets/T-040-whitespace-record-malformed.md` from the issue body, nothing else. |
| Head `45d3afc` | workflows, Qodo | Three checks green, Qodo complete with no finding (`review-2-extended.json`). The "Qodo approved" label was no longer on the pull request after this push; nobody had asked for that and it blocks nothing. |
| Merge | human | `30d6847`, Dec 2, 09:09 UTC, 27 minutes after the label. Issue #52 closed by GitHub. |
| After | workflows | Pages run green; `build.json` names `30d6847`. By hand on `main`: a stream with a blank record now prints `malformed empty record` and exits 1. |

This was the first label run since T-034 and T-035 changed the agent workflows (pinned
actions, no stored credentials). It ran without a retry, and it was the first ticket through
the commit gate that the same day's T-042 had added: both bot commits had to be Conventional
Commits to merge, and were.

Where it did not stop: nowhere. What was tried and failed: nothing. The ticket was small on
purpose, and its investigation had been checked twice before the bot saw it.

Where tracenotes itself ran on this ticket, with nobody starting it:

- **Before the merge, as a gate.** The required `check` job ran `tracenotes check` on the pull
  request's commits, twice: `checked 1: 1 passed` on the bot's first commit, `checked 2: 2
  passed` after the second. A bot commit with a header it could not read would not have merged.
- **After the merge, as the publisher.** The Pages run built from `30d6847`; the fix is on the
  live page under "Bug fixes" with a link to `23c9e76`, and the counts moved to 155 commits
  read, 121 shown.
- **For the next release, as the judge.** Asked for the commits since `v0.1.0`, it answers
  `0.2.0`, rule `feat`. A tag with another number would get no release.

And the ticket changed tracenotes itself: the reader that the gate, the publisher and the
release all use now reports a blank record, where it used to drop it.

One wart, seen in the published notes: the bot ended its subject with `(#52)`, the issue's
number. tracenotes reads a trailing `(#n)` as the pull request, so the entry links `pull/52`,
which GitHub redirects to the issue. The pull request was 56. Not fixed.

## Fresh setup

Ticket `tickets/T-045-readme-fresh-setup.md`, issue #54. The README still said "As of Day 10
of 23", had no setup steps, showed two of six commands and listed as "not yet" things that
exist. Rewritten: what the tool is, the live page and the release with a picture, the four
places the factory runs the tool, a quick start, every command, and a table of what the
factory needs that is not in the repository.

Then a fresh agent session, with no context and the instruction to read nothing but
`README.md`, followed it in a clean clone (`evidence/day21/t045/01-fresh-session-report.md`).
Every command worked as written, exit 0, nothing had to be changed: install, 475 tests with 0
failing, notes, next version (the first eight lines of its output identical to the README's),
commit check, help, the `log` and `parse` examples. It still reported seventeen gaps. Twelve
were fixed in the README, among them: three skipped tests on Windows against "everything green", no
expected output for two commands, outputs that depend on what is on `main`, a Git Bash claim
stronger than needed (the same works in PowerShell), "ignored" unexplained, "all commands read
stdin" wrong for `parse`, and no word that there is no installed binary. The other five were
written down and left: examples for `group`, `--config`, `--repo-url` and `--format json`
(`--help` has them), and what happens without an `origin` remote or without the tag locally.

What stays manual, named in the README and not walked through: the Qodo CLI and app, the
`CLAUDE_CODE_OAUTH_TOKEN` secret and the Claude GitHub app, the `ready-for-agent` label, branch
protection with three required checks, Pages with source "GitHub Actions", the two monitors,
and making a release.

Limits: the candidate README was copied into the clone because it was not on GitHub yet, so
the fresh session did not run the clone step; Windows only.

Qodo local review, issue #54 as the ticket (`evidence/day21/t045/local-review-1.json`, `-2.json`):

| Review | Finding | Level | What it said | Outcome |
|---|---|---|---|---|
| 1 | 0cfd1898 | Medium | The quick start fixes its range at `v0.1.0`; after the next release it is stale. | The range starts at the last version tag, asked from git. Run again as written. Resolved. The fresh session could not have found this: on the day it ran, the commands were right. |
| 1 | 4dde2548 | Low | "Every other type is named as written" is wrong for `perf` and `revert`. | Corrected. Resolved. (The T-044 ticket has the same slip in its investigation; the page folds those two sections like the minor ones, which is harmless.) |
| 1 | 6bbc01a4 | Low | The note on skipped tests promises counts that differ by platform. | No counts any more. Resolved. |
| 1, 2 | 04c14de9 | Medium | `assets/page.png` is not in the diff. | It is in the working tree and in the commit list; a local diff does not carry image bytes. To be read again on the pull request. |
| 2 | a1cb249d | Medium | The last tag need not be a release (a refused tag, a tag from elsewhere). | The command takes version tags on the first-parent line only, and the README says the quick start is a demonstration and where the release procedure is. |

Two fix rounds. The reviewer also asked for a second fresh pass from a real clone of the pushed
branch; planned once the branch is on GitHub.

PR 55, https://github.com/UBayouski/tracenotes/pull/55, opened by the human (body `Closes #54`).
The agent set the backlog row to `done (PR 55)`.

At `1bb387c`: the three checks green; Qodo's review complete with no finding
(`evidence/day21/pr55/review-1-extended.json`); the image finding of the local reviews did not
come back, the file is in the branch.

Second fresh pass, this time from GitHub (second half of
`evidence/day21/t045/01-fresh-session-report.md`): a new session cloned the pushed branch into an
empty folder and followed the README. Every step worked as written, clone included; the image
is in the clone. Six small gaps, two fixed (the `version` sample shows what follows; the `log`
example no longer names a tag).

PR 55 merged by the human (`fd10dcb`).

## Where the human stepped in

Every decision of the day that the factory could not make, in order.

| Ticket | Decision | Why it was the human's |
|---|---|---|
| all | Build the commit gate, the page and the release before the fresh ticket; then a better page and README "to sell the idea". | Scope and order. |
| T-042 | Fix finding b7394c5f in the pull request; then a one-edit test of a finding the agent disputed. | A disputed finding stops the loop. The test showed the reviewer was right. |
| T-042, T-043, T-025, T-044 | Four dismissals, each asked for and each recorded with a reason. | The agent never dismisses on its own. |
| T-043 | Keep line breaks in breaking notes; the ticket's wording amended. | A ticket is not changed to fit the code without a person. |
| every session ticket | First commit, pull request, merge. | Authorship and the last read. |
| T-025 | Pushed the tag `v0.1.0`. | Agents never create tags or releases. |
| T-040 | "go" for the issue; "go for label", held until PR 51 was merged; asked the agent to open the pull request; chose the bot over the session for the backlog commit; merge. | Every trigger is approved one by one. |
| repository | The website field of the About box. | A public setting. |

What the human did not have to do on the fresh ticket: write code, write tests, read a failing
check, answer a finding. Qodo's review of the bot's commit had none.

## What I missed

"I" is the agent in the session.

- **The release workflow, three times.** Written in one pass, and three local reviews in a row
  found a real fault in it; the pull request review found seven more things. Then my own fix
  was red on Linux, where a pipe into `grep -q` under `pipefail` read a match as a miss. Git
  Bash on Windows had passed it.
- **A finding I thought was wrong** (124b698b, a skipped matrix job and required checks). I
  argued; the human asked for a test; the reviewer was right.
- **Two hidden characters** (U+2800, U+FFFD) when I copied a list of them from one rule into
  another file. The pull request review found them.
- **My own test expectations**, several times: a count I had not checked against the product,
  so the red run failed for the wrong reason and one assertion was never seen failing. Qodo
  noticed that too.
- **A user name in evidence.** A test log with a temp path under the Windows account name was
  about to be committed; I found it by searching, late. One older file on `main` still has
  such a path.
- **The ticket for T-040** said no other test would change. Two do. Found while preparing the
  issue, before the bot ran.
- **The README**: a quick start that worked on the day and would have gone stale with the next
  release. The fresh session could not see that; the reviewer did.

Not verified by anyone: the page at a phone width; the README on Linux or macOS; a moved tag
between the two release jobs (dismissed as a known gap).

## Lesson

The gates earned their place on the code the agent was most sure of. The release workflow
looked finished after the first pass and its tests were green; it took four reviews, one
reviewer's doubt and one red Linux run before it was right, and then it worked the first time
it mattered. The small ticket the bot did alone went through without a single finding. Both
are the factory working: what decides the outcome is not how careful the agent feels but that
the investigation, the red test, the second reader and the person each see the change before
it counts.

And the tool belongs in its own factory. Since this week a commit that tracenotes cannot
read does not merge, the page is what tracenotes prints, and a release happens only at the
number tracenotes computes. When it is wrong, the factory that builds it is the first to
know.

## After the submission: the loose ends (T-046)

The human asked whether the story of the tool inside its own factory is a strong one. The
agent's answer: real and checkable, but late (two of the four uses are two days old) and told
in pieces. The human asked for the small things named in that answer, and for the item left
from the page list of T-044, the release badge. Ticket `tickets/T-046-loose-ends.md`, issue #59, pull request #60.

- **The page names the latest release.** `scripts/build-site.ts --release <tag>`; `pages.yml`
  asks GitHub which version tags have a release in a first step before the checkout (the only
  step with a token) and passes the nearest one on the commit's own line. The page says "when
  this page was built": a release cannot start a rebuild, because it is made with the
  workflow's own token. Red first (`evidence/day21/t046/01-tests-red.txt`, 5 failing). The
  workflow's shell lines were run by hand with the real list and with an empty one.
- **The phone width, at last.** A wrapper page with a 375-pixel frame can be captured where a
  narrow window cannot. It found a fault on the first look: the five links under the tiles had
  nothing between them, so the row could not wrap and "repository" ran off the screen
  (`04-page-375-before.png`). A space between them; test red first against the old markup
  (`05-tests-red-phone.txt`); `06-page-375-after.png`.
- **The bot's subject.** The `(#52)` wart was the factory's own instruction: the prompt told
  the bot to end its subject with the issue reference. It now asks for the ticket id and a
  `Refs #n` line in the body, and says why.
- **The story in one place:** `FACTORY.md`, "How the product became part of the factory", with
  the four steps, the human's question of Dec 1 and the sentence that two of the uses are new.
- **README:** two more examples (both run as written), the `## Unreleased` heading, the name in
  `--help`.

The ticket was reworded once by the agent before any review: criterion 1 said a page without
the option is "as before, byte for byte", which the phone fix cannot keep. Before that fix the
build without the option was compared with the live page and was identical.

Qodo local review, issue #59 as the ticket (`evidence/day21/t046/local-review-1.json` to `-3.json`):

| Review | Finding | Level | What it said | Outcome |
|---|---|---|---|---|
| 1 | e15d893f | Medium | A released tag the script refuses (`v1.2.3-rc.1`) would stop every Pages deployment, for an optional line. | The workflow passes only a plain version tag; anything else leaves the page without the line. |
| 1 | 33f39394 | Low | Pages left prereleases out, the release workflow keeps them. | Read the same way in both. |
| 1 | db3fb9ff | Low | A comment ended up above the wrong constant. | Moved. |
| 2 | cc712630 | Medium | Only the nearest tag was looked at: a refused tag would hide an older release. | The search of `release.yml`: every merged version tag, plain and released, nearest on the commit's own line. Run by hand for four cases (`09-tag-search-by-hand.txt`). |
| 2 | ce7c3e4d | Low | A test comment named a picture that had been renamed. | Corrected. |
| 3 | f5ad5054 | Low | "The notes always start with `## Unreleased`" is not true of the JSON form. | Reworded after the last review; documentation only. |

Two fix rounds. Review 3 introduced nothing but that Low. The same slip twice in one hour: a
shell script written through a heredoc lost its backslashes, and the test that pinned the line
lost them the same way and passed. Found by reading the file, not by the test.

`npm run check`: 488 tests, 485 pass, 3 skipped.

## After the submission: the page, a visual pass (T-047)

The human: "let's do it nice and shiny". Asked what was meant, the answer was the live page.
Ticket `tickets/T-047-page-polish.md`, issue #61, pull request #62.

- **What the policy leaves to work with.** One hashed style, no `style` attribute, no font, no
  image. So: the system fonts, colour, a gradient, borders, shadows, spacing. Nearly all of the
  pass is the style constant and touches no markup and no existing test.
- **One new thing with markup:** a bar under the tiles showing what the entries are (breaking,
  features, bug fixes, other). Its widths cannot come from the style, so it is an inline SVG
  whose rectangles carry the numbers of entries as attributes. Only numbers and fixed words
  are written. With no entry there is no bar.
- **Red first** for the markup (`evidence/day21/t047/01-tests-red.txt`, 5 failing). One
  existing test changed, as the ticket says: the list of the page's fixed class names got the
  new names.
- **Looked at:** wide light, wide dark, 375 pixels, and the lower part with the folded
  sections and the steps (`03` to `06`). Contrast of the palette computed (`07-contrast.txt`). `notes.json`, `notes.md` and `build.json` of a build of the real
  history are identical to a build from `main`.
- `assets/page.png` in the README is the new wide light picture.

What a test cannot say here is whether it looks good. That is the human's call on the pictures.


Qodo local review, issue #61 as the ticket (`evidence/day21/t047/local-review-1.json`, `-2.json`):

| Review | Finding | Level | What it said | Outcome |
|---|---|---|---|---|
| 1 | 280da51b | Medium | The section cards were all alike but for a dot; the ticket said each has its own colour. | Each main section card has an edge in its own colour; test red first (`08-tests-red-review-1.txt`). The goal line of the ticket now says the folded ones stay neutral. |
| 1 | a752179a | High | No page pictures under the evidence folder. | Not a fault of the change: the pictures are there, a local diff does not show binary files. Named in the context of review 2, which raised nothing. |

One fix round; review 2 introduced nothing. Its comment asked to take the width of the bar from
`counts.shown`; the bar keeps the sum of the entries it draws, which is the same number today
and cannot disagree with its own rectangles.

### The design, checked by two other models

The human asked for the design to be validated with the sparring tool: a brief without the
agent's own opinion, answered independently by Codex and by Antigravity
(`evidence/day21/t047/10-design-review-*`; 557 seconds, about 200 000 tokens together). Before
they ran, the agent said what it expected: sound, with gaps at the edges only (forced colours,
small wording).

Both called the design sound and both found what the agent had not:

| Found by | What | Outcome |
|---|---|---|
| both | Links in text were told apart by colour alone: 1.05 to 1 against the muted text. A commit link looked like the scope label next to it. | Underlined; commit and pull request links in the link colour. |
| both | The body font was 16 pixels, so the text ignored the reader's font size while the labels in `rem` grew. | `1rem`. |
| both | The grids had a least width a phone at a large font cannot give; a long commit type or version number could not wrap. | `min(100%, …)`, wrapping on the titles and the release line. |
| both | Forced colours: the bar becomes one block, dots and edges vanish. | A block for that mode: bar and dots out, legend stays, real borders. |
| both | "1 features". | Singular for one. |
| Antigravity | A folded card did not open at its left and right ends; no reaction to the pointer; the focus outline left the card; a radius rule bent the divider of an open section. | The control spans the card; outline inside; the rule removed. Seen in `06-page-folds-and-steps.png`. |
| Antigravity | The grey of "other" was 2 to 1 against the page; the parts of the bar had no boundary. | A darker grey (3.67 or more), a gap between the parts. |
| Antigravity | Weight 800 picks the black cut of Segoe UI on Windows. | 700. |
| Codex | A commit link is announced as seven characters; "show" is read as part of the control's name. | `aria-label` on both links; the words replaced by a drawn mark that turns. |

The human's decision: apply all. The ticket got criteria 8 to 14, each with the fault it
answers. Tests red first (`09-tests-red-design-review.txt`, 10 failing). One more existing test
changed, as the ticket says: the T-043 test that pins the two links of an entry.

Not taken: deeper heading levels and the footer outside `main` (markup that earlier tickets
pinned, for a gain nobody measured), a print style.

What stays unverified, and both reviewers said the same of themselves: no screen reader, no
Firefox or Safari, no real high-contrast session, no large font. Those criteria follow from
the rules, not from a run.

Lesson: the agent judged its own design from four pictures at the default settings, and every
fault the reviewers found lives outside those pictures: another font size, another colour
mode, another way of reading.



Qodo local reviews 3 and 4, after the design fixes (`local-review-3.json`, `-4.json`):

| Review | Finding | Level | What it said | Outcome |
|---|---|---|---|---|
| 3 | abbbd47e | Medium | An alternative text for the generated words "show" and "hide" is not read by every browser. | No generated words at all: a drawn mark that turns. Red first (`11-tests-red-review-3.txt`). |
| 3 | 558a5f2d | Low | The dot of the release line was not hidden in forced colours. | Hidden, in the rules that come with that line. |
| 4 | 778b39e7 | Medium | A gap of two pixels would cover a part of the bar two pixels wide. | One pixel. Red first (`12-tests-red-review-4.txt`). |
| 4 | 8b67539f | Low | The three fixed titles were kept in two lists. | One list for the card accents and the bar. |
| 4 | b20ee325 | Medium | A commit typed "Features" would be counted as a feature. | Not a fault: the product lower-cases a type, so its section is "features". Run through the CLI to see it; a test now holds it. No change of behaviour. |

Three fix rounds after Qodo reviews (1, 3 and 4), the limit of the factory.

`npm run check`: 503 tests, 500 pass, 3 skipped.

### On the pull request (PR 62)

Checks green at `0394957`. Qodo's review at that head: one open finding, informational.

| Finding | What it said | Outcome |
|---|---|---|
| 3dd826e3 | The bar was as wide as the number of entries, so one entry among several hundred would be less than a pixel and the gap line could cover it. | The human's decision: fix it. The bar is 1000 units wide; a part is its share in thousandths and never less than 20; the largest part gives up the difference. Label and legend keep the true numbers. Red first (`evidence/day21/t047/13-tests-red-pr62-review.txt`, 4 failing). Criterion 2 of the ticket changed with that decision and says so. |
| b20ee325 | The finding of local review 4 about a commit typed "Features", raised again. | Shown as outdated by Qodo at the head; not a fault (see above). |

`npm run check`: 505 tests, 502 pass, 3 skipped.

## After the submission: a favicon (T-048)

The human: "can we add favicon?". Ticket `tickets/T-048-favicon.md`, issue #63, pull request #64.

- **Not free.** The policy of the page refuses every image, an icon included. The agent laid
  out two ways: a fifth file and `img-src 'self'`, or the icon inside the page as a `data:` URL
  and `img-src data:`, and said the second lets any `data:` image through. The human chose the
  second, "unless any concerns". Looked at: the page has no place to name an image (no `<img>`,
  no `url(`, both held by tests) and every value from the history is escaped. No concern
  found, and the page keeps one thing the file would have cost: it asks the network for nothing.
- **The icon:** the three bars of the page on a dark tile; four rectangles of fixed text.
- **Red first** (`evidence/day21/t048/01-tests-red.txt`, 5 failing). Two existing tests of
  T-043 changed, as the ticket says: the one that forbade any `<link` and pinned the policy,
  and the one that reads every `href`.
- **Looked at:** the icon at 256, 64, 32 and 16 pixels and as it sits in a light and a dark tab
  (`03-icon-sizes.png`). Headless Edge shows no tab, so the policy was probed with the same
  URL as an image: shown under the new policy, refused under the old (`04-policy-probe.png`).
  The first try, reading the browser's log for a refusal, showed nothing for the control
  either and proved nothing; it was dropped.
- `notes.json`, `notes.md` and `build.json` of the real history are identical to a build with
  the script of `main`. The site is still four files.

Not checked: the icon in a real tab (the human looks after the merge), Safari.

`npm run check`: 510 tests, 507 pass, 3 skipped.

Qodo local review, issue #63 as the ticket (`evidence/day21/t048/local-review-1.json`): no
finding. Its comment asked for a note beside the policy saying that `img-src data:` is a
standing permission and which tests keep it to the icon; added.
