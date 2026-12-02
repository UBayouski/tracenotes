# tracenotes

Release notes with receipts. Every line links to the commit or pull request it came from, and
every version bump explains the rule behind it.

**Live:** <https://ubayouski.github.io/tracenotes/> (its own release notes, rebuilt on every push)
· **Release:** [v0.1.0](https://github.com/UBayouski/tracenotes/releases/tag/v0.1.0) (number and
notes decided by tracenotes)

[![The published page: the latest release, tiles with the counts, a bar of what the entries are, then the notes by section](assets/page.png)](https://ubayouski.github.io/tracenotes/)

Built during the [Qodo Hackathon 2026](https://hackathon.qodo.ai/), "Build a Software Factory
in 30 Days". The repository is two things: the tool, and the factory that builds it (tickets,
gates, agents, reviews). The factory runs the tool on itself in four places:

| Where | What tracenotes does there |
|---|---|
| Every pull request | `tracenotes check` on the pull request's commits, inside the required `check` job. A commit header that is not Conventional Commits blocks the merge. |
| Every push to `main` | `tracenotes render` writes the notes of the whole history; GitHub Pages serves them with a link on every entry. |
| Every version tag | `tracenotes version` computes the number from the commits since the last release. A tag with another number gets no release; the right one gets a GitHub Release with the notes `tracenotes render` writes. |
| On request | The `release-notes-audit` skill proves for a git range that every commit is in the notes exactly once. |

## Quick start

Needs git and Node 24 or newer. No build step, no runtime dependencies, no account, no token.

```sh
git clone https://github.com/UBayouski/tracenotes.git
cd tracenotes
npm install          # development tools only (typescript and its types); nothing at runtime
npm run check        # typecheck + tests, about 20 seconds
```

`npm run check` ends with a summary; `fail 0` is the result that counts (nearly 500 tests). Some
skipped tests are normal: a few need POSIX file modes or a Linux shell and are skipped on
Windows, one is for Windows only.

There is no installed `tracenotes` binary: the tool is run as `node src/cli.ts <command>`, and
Node 24 is needed because it runs the TypeScript files directly.

Then run it on this repository's own history, from the last version tag to now. The lines are
for bash (Git Bash on Windows). This is a demonstration, not the release procedure: a version
tag counts as a release only if it has a GitHub Release (see the
[releases](https://github.com/UBayouski/tracenotes/releases)), and `AGENTS.md` ("Releases") has
the commands for choosing the next tag.

```sh
F='%H%x1f%an%x1f%aI%x1f%B%x1e'
# the last version tag on this branch's own line, for example v0.1.0
LAST=$(git describe --tags --abbrev=0 --first-parent --match 'v[0-9]*')

# the notes of everything since the last release, every entry linked
git log --format="$F" "$LAST"..HEAD | node src/cli.ts render --origin

# the next version, with the rule and the commits that produced it
git log --format="$F" "$LAST"..HEAD | node src/cli.ts version --current "${LAST#v}"

# are all commit headers Conventional Commits? exit 1 if not
# (git leaves the merge commits out, so the tool is told not to guess which ones are merges)
git log --format="$F" --no-merges "$LAST"..HEAD | node src/cli.ts check --no-merge-skip
```

What comes out depends on what has been merged since that tag (right after a release nothing has: the
stream is empty and each command says `error: empty git log stream on stdin`, exit 2). `render` prints Markdown with
a link on every entry and ends with a line like `_4 of 5 commits shown; 1 merge commits
ignored; 0 malformed records skipped._`: merge commits are counted and left out. `check` prints
one line like `checked 4: 4 passed, 0 failed, 0 skipped, 0 malformed`. Right after
`v0.1.0`, with one new feature merged, `version` started like this:

```text
{
  "current": "0.1.0",
  "next": "0.2.0",
  "bump": "minor",
  "rule": {
    "id": "feat",
    "description": "A new feature (type feat) with no breaking change bumps the minor version."
  },
  "triggers": [ ... the commits that produced it ... ],
  "counts": { ... "ignored" counts the merge commits ... }
}
```

`node src/cli.ts --help` prints the exact usage of every command.

## Commands

All but `parse` read a `git log` stream on stdin; tracenotes never runs git for the log itself.
Breaking changes, features, fixes, performance changes and reverts get titled sections
("Features", "Bug fixes", ...); every other commit type is a section named after the type as
written, and commits that are not Conventional Commits
are listed under "Unclassified".

- `parse`: one Conventional Commits message into structured data (scope, breaking-change
  markers, footers, issue references, PR number from squash-merge subjects).
- `log`: a whole log stream into commits with SHA, author and date; unreadable records are
  listed, not dropped.
- `group`: commits into release-note sections, with unclassified and ignored commits counted.
- `render`: Markdown release notes where every entry carries its source, linked when
  `--repo-url` is given, or with `--origin` from the repository's own origin remote (credentials
  dropped, nothing sent over the network); `--format json` prints the same notes as a document.
- `version --current <x.y.z>`: the next version with the rule and the commits that produced it.
- `check`: every commit in the stream checked against the Conventional Commits header; failing
  commits and unreadable records are listed, merge commits skipped and counted, exit 1 on a problem.
  A merge commit is told by its message; `--no-merge-skip` checks every commit, for a stream
  from `git log --no-merges`.
- `--config <path>` on `group`, `render` and `version`: ignore patterns; ignored commits stay
  counted and a breaking change is never ignored.

Two more examples:

```sh
# the same notes as a JSON document, links built from a URL you give
git log --format='%H%x1f%an%x1f%aI%x1f%B%x1e' -20 | node src/cli.ts render --format json --repo-url https://github.com/UBayouski/tracenotes

# leave documentation commits out of the notes; they are still counted, as ignored
echo '{"ignore": ["^docs"]}' > ignore.json
git log --format='%H%x1f%an%x1f%aI%x1f%B%x1e' -20 | node src/cli.ts group --config ignore.json
rm ignore.json
```

The Markdown notes always start with the heading `## Unreleased` (in the JSON document it is
`"title": "Unreleased"`): tracenotes describes the commits it
is given and leaves naming the release to whoever cuts it (the release workflow puts a line with the version in its
place). And `--help` writes `tracenotes <command>`, the tool's name; in
this repository that is `node src/cli.ts <command>`.

Not built: writing `CHANGELOG.md` into the repository, an MCP server.

### The stream format

```sh
git log --format='%H%x1f%an%x1f%aI%x1f%B%x1e' -5 | node src/cli.ts log     # the last five commits
```

The fields are SHA, author, ISO 8601 date, and full message, separated by the ASCII unit
separator; records end with the record separator. Output has `commits`, `malformed` (with a
reason per record), and `count`, which always equals the two lengths added together. Nothing
in the range is dropped silently.

One message can also be given directly:

```sh
node src/cli.ts parse "feat(parser)!: drop legacy footer syntax (#17)"
```

## The factory

`FACTORY.md` has the whole path from a ticket to `main` on one diagram, every gate with who
decides, and the known gaps. `AGENTS.md` has the rules agents and contributors work under.
`BACKLOG.md` is the plan, `tickets/` the tickets, `journal/` the daily log, `evidence/` the raw
output behind every claim in the journal.

In short: a ticket with a checked Investigation section → tests red first → `npm run check` →
Qodo local review until no valid High or Medium finding is open → a human commits and opens the
pull request → required checks and Qodo's review of the head → a human merges → Pages publishes,
two outside monitors watch the published files.

Running the tool and its tests needs nothing but the quick start. Running the factory on a fork
needs things that are not in the repository, set up by a person:

| What | Where | Needed for |
|---|---|---|
| Qodo: the CLI signed in, and the Qodo app on the repository | qodo.ai | Local reviews (gate 3) and the review of every pull request |
| Secret `CLAUDE_CODE_OAUTH_TOKEN` and the Claude GitHub app | Repository settings → Secrets | The label lane (`agent-ticket.yml`) and `@claude` fixes (`agent-fix.yml`) |
| Label `ready-for-agent` | Repository labels | Starting the label lane on an issue |
| Branch protection on `main` requiring `check (ubuntu-latest)`, `check (windows-latest)`, `ticket-link` | Repository settings → Branches | Gate 5a being enforced, not only run |
| GitHub Pages with source "GitHub Actions" | Repository settings → Pages | The published notes |
| The two monitors | Checkly and Better Stack | Alerts when the published files lose the known entry |

A release is made by a person: ask `tracenotes version` for the number, set it in
`package.json` through a pull request, then push the tag `v<number>` on `main`. `AGENTS.md`
("Releases") has the exact commands.

## Development

```sh
npm run check      # typecheck + tests
npm test
npm run typecheck
```

Rules for contributors and agents are in `AGENTS.md`. How a ticket gets to `main`, with every
verification gate on one diagram, is in `FACTORY.md`.

Agent skills for this repository live in `.claude/skills/` (Agent Skills format, found by Claude Code
in this folder): `release-notes-audit` renders the notes for a git range and proves every commit is
accounted for once and linked to its source (`scripts/audit.ts` inside the skill does the
comparison).

## Reuse and licensing

- Conventional Commits specification 1.0.0 (CC BY 3.0) as the grammar reference.
- AGENTS.md rule 7 ("Show the Invisible") and the idea of a source-hygiene test that prints the
  escape to write are borrowed from [pasokh](https://github.com/TheNickRubin/pasokh) by
  TheNickRubin, narrowed to invisible and control characters. The rule text and the code are
  written for this project; nothing is copied.
- No third-party code is vendored. Dev dependencies: `typescript`, `@types/node`.

License: MIT.
