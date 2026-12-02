# T-045: the README gets a stranger from a clean checkout to a working tool

**Goal.** Someone who has never seen the repository, or an agent session with no context, can
follow `README.md` from `git clone` to green tests and real output, and learns from the same
page what the project is, where it runs on itself, and what the factory needs that is not in
the repository.

**Why.** The final challenge of the hackathon asks for it: update the README, have a fresh
agent session follow it from a clean checkout, fix the gaps, write down what stays manual.

**Investigation.** Done Dec 2 on `main` at `7d77e8b`, by reading `README.md` and running its
commands.

- The Status section says "As of Day 10 of 23 (Nov 13)" and lists as not built two things that
  exist in another form since: ranges by tag (the release workflow) and running on its own
  history (Pages). It does not mention the release `v0.1.0`.
- There is no setup section. `npm install` appears under Usage; `git clone`, the Node version
  check and "run the tests first" are not on the page as steps.
- Usage shows `parse` and `log` only. `render`, `version` and `check`, the three commands the
  factory itself runs, have no example. Tried on this repository: with
  `F='%H%x1f%an%x1f%aI%x1f%B%x1e'`, `git log --format="$F" v0.1.0..HEAD` piped into
  `render --origin`, `version --current 0.1.0` and (with `--no-merges`) `check --no-merge-skip`
  all work in Git Bash; `version` prints `next 0.2.0`, rule `feat`.
- What the factory needs outside the repository, checked with `gh`: the secret
  `CLAUDE_CODE_OAUTH_TOKEN` (the only secret the workflows name), the label `ready-for-agent`,
  branch protection requiring `check (ubuntu-latest)`, `check (windows-latest)` and
  `ticket-link`, Pages with build type `workflow`; and, not visible to `gh`, the Qodo app and
  CLI and the two monitors.
- No test reads `README.md`.
- `FACTORY.md`, release row: "the tag's commit is on `main`" is less than the workflow checks
  since PR 51 (the first-parent line of `main`).

**Acceptance criteria.**

1. `README.md` opens with what the tool is, the live page, the release, a picture of the page,
   and the four places the factory runs the tool.
2. A "Quick start" that needs only git and Node 24: clone, install, `npm run check`, then three
   commands on the repository's own history with what to expect. Every command on the page was
   run as written.
3. Every command of the CLI is listed; nothing is called "not yet" that exists.
4. A section on the factory: where its rules are, the path in one paragraph, and a table of
   what must be set up by a person outside the repository.
5. A fresh agent session, given only the repository URL and "follow the README", gets from a
   clean clone to green tests and the three outputs. Its report is kept under
   `evidence/day21/t045/`; every gap it finds is fixed in the README or written down as manual.
6. `FACTORY.md`'s release row says first-parent line. `npm run check` passes.

**Out of scope.** Code; the CLI's help text; setting up a fork's factory for real.

**Verification.** The fresh session's report; `npm run check`.
