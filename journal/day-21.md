# Final 3 days — Nov 30 to Dec 2 — Finalize your software factory

Brief: https://github.com/orgs/qodo-hackathon/discussions/23. One thread for the last three
days. Run the factory on a fresh, small ticket from request to review and keep the ticket and
the reviewed pull request; write down every decision the factory could not make. Update the
README, then let someone else or a fresh agent session follow it from a clean checkout. Post the
final submission. Deadline: midnight Pacific at the end of Dec 2. (The plan had three days:
"Step away from the factory", "Make it reproducible", "Submit your factory". The thread is
canonical.)

Status: in progress.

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

## The fresh ticket

_To be filled in._

## Fresh setup

_To be filled in._

## Where the human stepped in

_To be filled in._

## What I missed

_To be filled in._

## Lesson

_To be filled in._
