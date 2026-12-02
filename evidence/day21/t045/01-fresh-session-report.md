# Fresh agent session follows the candidate README (Dec 2)

A new agent session with no context of the project. Its instructions: follow the README's
"Quick start" literally in a clean clone, then the other commands the README shows; read
nothing but `README.md`; change no file; report every step and every gap.

The clone: `git clone https://github.com/UBayouski/tracenotes.git` at `7d77e8b`, tag `v0.1.0`
present, with the candidate `README.md` and `assets/page.png` of T-045 copied in (they were not
on GitHub yet), so the clone and `cd` steps were done for it.

Versions: Node v24.22.1, npm 11.19.1, git 2.53.0.windows.2, Git Bash (bash 5.2.37), Windows 11.

## Steps (all as written, all exit 0, nothing needed a change)

| # | Command | Result |
|---|---|---|
| 1 | `npm install` | `added 3 packages`, 0 vulnerabilities, 1.4 s |
| 2 | `npm run check` | tests 475, pass 472, fail 0, skipped 3; 16.8 s |
| 3 | `F='%H%x1f%an%x1f%aI%x1f%B%x1e'` | set |
| 4 | `git log --format="$F" v0.1.0..HEAD \| node src/cli.ts render --origin` | 16 lines of notes, every entry linked; footer `4 of 5 commits shown; 1 merge commits ignored; 0 malformed records skipped.` |
| 5 | `... \| node src/cli.ts version --current 0.1.0` | first eight lines identical to the README's JSON (`next` 0.2.0, rule `feat`), then `triggers` and `counts` |
| 6 | `git log --format="$F" --no-merges v0.1.0..HEAD \| node src/cli.ts check --no-merge-skip` | `checked 4: 4 passed, 0 failed, 0 skipped, 0 malformed` |
| 7 | `node src/cli.ts --help` | usage of all six commands |
| 8 | the `log` example | JSON with 5 commits, `malformed` empty, `count` 5 |
| 9 | the `parse` example | the JSON for `feat(parser)!: ... (#17)`, `prNumber` 17 |

The three skipped tests are the ones about file modes and links, which Windows cannot run.

## Gaps it reported, and what was done

| Gap | Outcome |
|---|---|
| "Everything green" but 3 tests skipped on Windows; no expected totals | README now says fail 0 is the result that counts and that Windows skips three file-mode tests |
| No expected output for `render` and `check` | One line of expected output added for each |
| The outputs depend on what is on `main` after `v0.1.0`; the shown `0.2.0` holds only while that range has a feature and no breaking change | Said in the README |
| "Use Git Bash" stronger than needed: the same worked in PowerShell with `$F='...'` | README says the lines are for bash; the PowerShell form was dropped again when the range became `$LAST` (Qodo local review finding 0cfd1898) |
| `ignored` and "merge commits ignored" not explained in the quick start | One sentence added |
| Why `check` gets `--no-merges` and `--no-merge-skip` | One sentence next to the command |
| "All commands read stdin" is wrong for `parse` | Corrected |
| `tracenotes <command>` in the table vs `node src/cli.ts <command>` in the examples | README says there is no installed binary |
| "The second command" is easy to miscount | Reworded |
| `npm install` comment says two packages, npm adds three | Comment reworded |
| No example for `group`, `--config`, `--repo-url`, `--format json` | Not added: `--help` has them. Written down, not fixed |
| Sections titled by raw type (`docs`, `test`) next to "Features" unexplained | One sentence added under Commands |

## What stays manual (the README's factory table; none of it attempted)

Qodo CLI sign-in and the Qodo app; the `CLAUDE_CODE_OAUTH_TOKEN` secret and the Claude GitHub
app; creating the `ready-for-agent` label; branch protection with the three required checks;
GitHub Pages with source "GitHub Actions"; the two monitors in Checkly and Better Stack;
making a release (number, `package.json`, tag). The README names each and where it is set; it
does not walk through the vendors' sign-up screens.

## Limits of this run

The candidate README was copied into the clone, not cloned from GitHub. The clone step itself
was not run by the fresh session. Linux and macOS were not tried.

## Second pass, from GitHub (Dec 2, after the branch was pushed)

Another fresh session, same instructions, starting in an empty folder: `git clone --branch
t-045-readme-fresh-setup` of the repository at `1bb387c` (the branch option was the one allowed
deviation, since the README was not on `main` yet). Qodo's local review had asked for this pass.

Every step worked as written, exit 0: clone (2 s), `npm install` (3 packages), `npm run check`
(475 tests, 472 pass, 0 fail, 3 skipped, 16 s), `LAST` = `v0.1.0`, `render` (6 entries, all
linked, `_6 of 7 commits shown; 1 merge commits ignored; 0 malformed records skipped._`),
`version` (first eight lines identical to the README, then `triggers` and `counts`), `check`
(`checked 6: 6 passed, 0 failed, 0 skipped, 0 malformed`), the `log` and `parse` examples,
`--help`. `assets/page.png` is in the clone: 82,387 bytes, 900 x 1000. `git status` empty at
the end.

Six small gaps; two fixed in the README (the `version` sample now shows that `triggers` and
`counts` follow and what `ignored` counts; the `log` example no longer names `v0.1.0`). Left:
`--help` writes `tracenotes <command>` while the README runs `node src/cli.ts` (the README says
so beforehand); the `## Unreleased` heading of the notes is not explained; the check prints
about 600 lines before its summary.
