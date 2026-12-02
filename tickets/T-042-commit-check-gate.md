# T-042: tracenotes checks the commits of every pull request

**Goal.** The required `check` workflow runs `tracenotes check` on the commits of each pull
request, so the product is a gate in its own factory and a commit message that breaks the
convention cannot reach `main` through a pull request unnoticed.

**Why.** tracenotes was chosen so that the factory would use its own product. Since Day 20 the
factory publishes its own release notes with it, and the Day 13 skill audits them, but no
decision in the factory depends on it. `AGENTS.md` has said since Day 2 that commit messages
follow Conventional Commits; nothing enforces it, and the `check` command built on Day 12 for
exactly this is run by no workflow. This pull request edits a workflow, so it is inside the
approval guard on `.github/workflows/**`.

**Investigation.** Done Dec 1 on `main` at `288b828`, by running the command the ticket
describes on the history that exists. Output: `evidence/day21/t042/01-history-check.txt`.

- The whole history: `checked 127: 87 passed, 12 failed, 28 skipped, 0 malformed`. Twelve
  commits on `main` break the rule in `AGENTS.md`. Every one is a human commit; the seven bot
  commits and the agent's session commits all pass.
- Per merged pull request (range `M^1..M^2` of each merge commit): 24 would have passed, 4 would
  have failed: #21 (`PR commit to resolve issue`), #36 (a header with two leading spaces, the
  title problem noted in the Day 16 journal), #38 (`Fixing Arnica findings`), #42
  (`Journal updates`). The other 8 failing commits were pushed to `main` directly (journals and
  evidence after a merge), which a pull-request gate does not see.
- So the gate is not decoration: it would have stopped one pull request in seven, and each time
  for a message that now reads as Unclassified in the published notes.
- `check` already does what a gate needs (`src/cli.ts`, `check`): one line per failing commit
  with its short SHA and header, merge commits skipped and counted, a summary line, exit 1 on a
  failure or an unreadable record, exit 0 otherwise. Nothing in `src/` has to change.
- What the workflow has to give it: on a `pull_request` event the checkout is the merge commit
  with one commit of history, so the pull request's own commits are not there. With
  `fetch-depth: 0` the range `base.sha..head.sha` from the event resolves. Merge commits from
  "update branch" are skipped by `check`.
- The values of the range come from the event payload. They are passed through `env`, never
  written into the script text, as the existing workflows do.
- Branch protection requires the contexts `check (ubuntu-latest)`, `check (windows-latest)` and
  `ticket-link`. A step inside the existing `check` job needs no change to that setting; a new
  job would add a context nobody requires.
- A failing commit can only be fixed by rewording it, which rewrites the branch. Agents never
  amend or force-push (`CLAUDE.md`, `AGENTS.md`); every failure found above was a human commit,
  and the human may reword their own. The administrator bypass on `main` stays as it is.
- Alternatives not taken: checking the pull request title only (it is the squash subject, but
  28 of the 36 pull requests here were merged with a merge commit, which keeps every commit); a non-blocking annotation (a rule that is
  reported and not enforced is where this ticket started); checking pushes to `main` too (the
  check would turn `main` red after the fact for a commit that is already there).
- What changed in the ticket: the first idea was "run `check` in CI". The investigation set the
  scope to pull requests only, named the step's place (inside the required job), and added the
  rule about who rewords a failing commit.
- Changed again after the first Qodo local review (Dec 1): the first version piped the event's
  `base.sha..head.sha` into plain `check`. `check` tells a merge commit by its message, because
  the stream has no parents, so an ordinary commit titled "Merge feature branch" would have
  passed the gate unread (finding 28431eb9). The product got the `--no-merge-skip` option, which
  the first version of this ticket had ruled out, and the range now comes from the merge
  checkout. An empty range used to end in a usage error (12ee2774).

**Acceptance criteria.**

1. On a `pull_request` event the job `check (ubuntu-latest)` runs `tracenotes check` over the
   commits the pull request adds: the range `HEAD^1..HEAD^2` of the merge commit GitHub checks
   out (first parent the base as it is now, second parent the head), read with the log format
   `tracenotes log` documents. The step fails the job when `check` exits non-zero, and its log
   shows `check`'s own lines (the failing commits and the summary). Merge commits are left out
   by git (`--no-merges`), not guessed from the message: `check` gets a `--no-merge-skip` option
   under which a message that starts with `Merge ` is checked like any other, and the step
   passes it. A pull request that adds no commit of its own is green and the log says so.
2. The step does not run on a push to `main` or on the Windows job. The typecheck and the tests
   still run on both systems for both events, unchanged.
3. The checkout fetches the full history and still sets `persist-credentials: false`. No
   `${{ }}` expression appears inside the step's script. A failing git command fails the step,
   and so does a checkout that is not a merge commit.
4. Tests in `tests/` fail when `check.yml` no longer has the step or one of its parts, and they
   run the step's own script, taken from the workflow file, in a git repository built for the
   test: conventional commits pass; an unconventional one fails and is named; an ordinary commit
   titled "Merge ..." fails; a real merge of the base into the branch is left out together with
   the base commits it brings; an empty range is green. The script tests run on Linux, where the
   step runs. Tests are shown red before the code is changed. All run in `npm run check`.
5. `AGENTS.md` says that every commit of a pull request has a Conventional Commits header, that
   the `check` job enforces it with tracenotes, that a failing human commit is the human's to
   reword, that agents never rewrite a commit to pass it, and that commits pushed to `main`
   directly are not checked.
6. `FACTORY.md` names the commit check in gate 5a (diagram and table) and lists the uncovered
   direct pushes under Known gaps. `README.md` says where the factory uses tracenotes.
7. On this ticket's own pull request the step runs and is green, and its log shows the summary
   line for the pull request's commits. The same command run by hand on the range of pull
   request #38 exits 1 and names `8e15dc9`; both outputs are kept under `evidence/day21/t042/`.
8. The action pins and checkout-credentials tests pass with the changed workflow.
   `npm run check` passes.

**Out of scope.** Checking pushes to `main`; rewording the twelve old commits; the pull request
title; a release step that uses `tracenotes version` (T-025); any change to `check` beyond the
`--no-merge-skip` option.

**Added on the pull request (human, Dec 1).** Rerunning the check when a pull request is
retargeted to another base without a push was out of scope at first. Qodo raised it again on
PR 46 (b7394c5f) and the human chose to fix it there: `check.yml` listens to `edited` and
reruns its jobs on every edit. A first version ran them only when the base had changed; a
skipped matrix job blocked the merge (124b698b), so it was taken back.

**Verification.** `npm run check` (new test for criterion 4; the pin and credential tests read
the workflow). By hand: the pipe of criterion 1 on this branch's range (exit 0) and on #38's
range (exit 1). On the pull request: `gh pr checks` and the log of the new step.
