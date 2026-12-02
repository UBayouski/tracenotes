# T-040: the git log reader reports a whitespace-only record as malformed

**Goal.** A record of the git log stream that holds nothing but whitespace is reported in
`malformed`, like any other record that is not a commit. Today it disappears without a trace.

**Why.** The module's first promise is "nothing vanishes: records that cannot be parsed are
reported in `malformed` with a reason" (`src/gitlog.ts`). One kind of record breaks it. Found on
Day 19 in the rule 6 sweep (T-039, `journal/day-19.md`) and left open. Since then two parts of
the factory had to work around it: the Pages build counts terminators itself before it trusts
the reader (T-041, Qodo finding 7cb90af9), and since T-042 `tracenotes check` is a required
gate on every pull request, where "checked 2, exit 0" for a stream of three records is a wrong
answer.

**Investigation.** Done Dec 2 on `main` at `e12ce8f`, by reading `src/gitlog.ts`,
`tests/gitlog.test.ts`, `scripts/build-site.ts` and running the CLI
(`evidence/day21/t040/01-investigation.txt`).

- `parseGitLog()` splits the stream at the record separator (0x1e) and skips every piece that
  is whitespace-only (`if (raw.trim().length === 0) continue;`, line 103). The comment gives the
  reason for one piece only: the text after the last terminator, usually one line break, is
  framing. The condition skips such a piece anywhere in the stream.
- Reproduced: a stream of three terminated records (commit, `"\n  \n"`, commit) gives
  `checked 2: 2 passed, 0 failed, 0 skipped, 0 malformed`, exit 0, and `log` prints `count: 2`.
  A record `junk` in the same place gives `malformed missing fields` and exit 1.
- Which pieces are records: every piece that is followed by a separator. Only the piece after
  the last separator is framing. For a stream as git writes it, that last piece is `"\n"` (or
  empty), and every other piece starts with the line break git puts after the previous
  terminator; `parseRecord()` already removes those leading line breaks.
- An existing test pins the old behaviour for two inputs: `tests/gitlog.test.ts`, "empty or
  whitespace-and-separator-only input yields an empty result" (Day 3, criterion 4), with
  `"\x1e\n\x1e"` and `"\n\x1e  \n"`. Both contain terminated empty records. Under this ticket
  they are malformed records, so that test changes: this is a change of a Day 3 decision, made
  here on purpose. Input with no separator at all (`""`, `"   \n"`) stays an empty result.
- The publishing scripts count terminators themselves and refuse on any malformed record
  (`readWholeHistory()`: in `scripts/build-site.ts` on `main` at `e12ce8f`, in
  `scripts/history.ts` once T-025 is merged). With this change the reader reports the case
  itself, so such a stream is refused one check earlier, with another message: today
  `the history has 3 records but 2 commits`, afterwards
  `the history has 1 malformed record; first: "empty record"`. The scripts' own count stays
  (nothing else may slip through it) and their code needs no edit. Tests that pin the old
  message for a whitespace-only record change their expected message:
  `tests/build-site.test.ts`, "refuses a stream whose records are not all commits", and, if
  present, the same assertion in `tests/release.test.ts`. *(Corrected Dec 2: the first version
  of this ticket said no test of the site build changes.)*
- No other caller depends on the skip: `group`, `render`, `version` and `check` take the
  result of `parseGitLog()` and already count and report `malformed`.

**Acceptance criteria.**

1. In `parseGitLog()`, a piece followed by a record separator that is empty or whitespace-only
   goes to `malformed` with `raw` unchanged and the reason `empty record`. It is counted in
   `count`. The order of `malformed` follows the input.
2. The piece after the last separator is still skipped when it is empty or whitespace-only. A
   stream with no separator that is empty or whitespace-only still gives
   `{ commits: [], malformed: [], count: 0 }`.
3. A stream as git writes it (records terminated by 0x1e, a line break after each) parses as
   before: same commits, no malformed record. The byte order mark handling is unchanged.
4. Through the CLI: for the three-record stream of the investigation, `check` prints
   `malformed empty record` and `checked 3: 2 passed, 0 failed, 0 skipped, 1 malformed` and
   exits 1; `log` prints `count` 3 with one malformed record.
5. Tests, red first: criterion 1 for `""`, `"  "`, `"\n \t\n"` between two commits and as the
   first record; criterion 2; criterion 4. The Day 3 test is split: the two inputs without a
   separator keep their expectation, the two with separators expect malformed records. The
   tests of the publishing scripts named in the investigation expect the new message; no
   other existing test changes.
6. The doc comment of `parseGitLog()` and the module comment say what is framing and what is a
   record. `README.md` needs no change unless it describes the skip.
7. `npm run check` passes.

**Out of scope.** A last record without its terminator (still read as a record; the Pages build
refuses it on its own); the reasons of other malformed records; removing the terminator count
from the publishing scripts; any change to `check`, `group`, `render` or `version`.

**Verification.** `node --test tests/gitlog.test.ts tests/cli.test.ts` (red before, green
after); `npm run check`; by hand, the two commands of the investigation again, output kept
under `evidence/day21/t040/`.

