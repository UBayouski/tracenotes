# T-043: the published page shows the release notes

**Goal.** `https://ubayouski.github.io/tracenotes/` shows the release notes themselves, readable
by a person who has never seen the repository: what tracenotes is, which commit the page was
built from, the sections with their entries and a link from every entry to its commit. Today
the page is three links to files.

**Why.** The page is the one place where the product's output is visible without a clone. Since
Day 20 it holds only links to `notes.md`, `notes.json` and `build.json`; a visitor has to open
a raw Markdown file to see what tracenotes does. The fixed page was chosen on purpose (T-041,
criterion 4: "no text taken from the history", so nothing from a commit message could end up in
HTML). This ticket replaces that decision with escaping.

**Investigation.** Done Dec 2 on `main` at `e12ce8f`, by reading `scripts/build-site.ts`,
`tests/build-site.test.ts`, `src/render.ts`, `.github/workflows/pages.yml` and the live files.

- `buildSite()` already has everything the page needs: `groupGitLog(log)` and the commit. The
  product exports `notesDocument(groups, { repoUrl })`, the data both `notes.json` and
  `notes.md` are printed from: sections, entries with raw (unescaped) `scope`, `subject`,
  `breakingNotes`, and a `source` with `sha`, `shortSha`, `commitUrl`, `prNumber`, `prUrl`,
  plus `counts`. The page is built from that same document, so it cannot disagree with the two
  files.
- The live history: 133 commits, 104 shown in 8 sections, 29 ignored (merge commits). The page
  is a few tens of kilobytes; no paging is needed.
- What reaches HTML from the history: `scope`, `subject`, `breakingNotes`, `shortSha`. All are
  text and must be escaped. The link targets are built by the product from the checked
  repository URL (`checkRepoUrl`: `https://<host>/<owner>/<repo>`, a fixed character set), the
  40-hex SHA and a number; they hold no free text, and are escaped as attribute values anyway.
- A commit subject can hold control characters and the invisible direction marks the source
  hygiene test knows (`tests/source-hygiene.test.ts`). In a page they could reorder what a
  reader sees. The page shows them as visible `\uXXXX` text.
- One existing test pins the old page: "index.html links the three files and holds nothing
  from the history (criterion 4)". It is replaced. No other test reads `index.html`'s content.
- The two monitors read `notes.json` (Checkly) and `notes.md` (Better Stack); neither reads
  the page. `pages.yml` needs no change: same four files, same command.
- What changed in the ticket: the first idea was a new `render --format html` in the product.
  Left out: a third output format is a product decision with its own contract (T-007 took a
  day for JSON); the page is the factory's use of the product and stays in `scripts/`.

**Acceptance criteria.**

1. `index.html` is built from `notesDocument()` for the same groups and repository URL as
   `notes.json`. It shows: the name and one sentence on what tracenotes is and how the page is
   made; the commit it was built from (short SHA, linked) and the counts (commits, shown,
   ignored); every section title in document order; under it every entry with its scope (if
   any), its subject, a link to its commit with the short SHA as text, and a link to its pull
   request when the document has one; the breaking notes of an entry under it. A breaking note
   of several lines keeps its lines: a line break in it (LF or CR LF) is a line break on the
   page. *(Added Dec 2 by the human's decision on Qodo local review findings 0ab101b1 and
   fba75d7d, which asked for opposite things.)*
2. The number of entry elements on the page equals `counts.shown`, and each links the
   `commitUrl` of its entry.
3. Every value from the document is escaped where it is written: `&`, `<`, `>`, `"` and `'`.
   Every character the source hygiene check calls invisible is shown as `\uXXXX` text (above
   U+FFFF: `\u{XXXXX}`): control characters, format characters such as direction marks and
   zero width characters, every space but the ordinary one, line and paragraph separators,
   and a surrogate without its pair. The one exception is the line break inside a breaking
   note (criterion 1). *(Widened Dec 2 after Qodo local review finding 6cceaf42; the first
   version listed C0, DEL, C1, the two separators and nine direction marks.)*
   A subject `<script>alert(1)</script>` appears as text and adds no element.
4. The page runs no script and loads nothing: no `<script>`, no external stylesheet, font or
   image. It carries a Content-Security-Policy `<meta>` with `default-src 'none'`, the hash of
   its one inline `<style>`, `base-uri 'none'` and `form-action 'none'`.
5. The page still links `notes.md`, `notes.json` and `build.json`, and links the repository.
   It follows the reader's light or dark setting and is readable on a phone (viewport meta, no
   fixed width).
6. The build stays deterministic: the same stream, commit and URL give the same bytes; no
   time on the page. `notes.json`, `notes.md` and `build.json` are byte-identical to before.
7. Tests, red first, for criteria 1 to 6; the old criterion 4 test of T-041 is replaced.
   `npm run check` passes.
8. `README.md` and `FACTORY.md` say that the page shows the notes. T-041's ticket gets a note
   that its criterion 4 was replaced by this ticket.

**Out of scope.** An HTML output format in the product; a version recommendation on the page
(T-025); grouping by release; search or filters; a custom domain; changing the monitors.

**Verification.** `node --test tests/build-site.test.ts` (red before, green after);
`npm run check`; by hand, the build command of `pages.yml` on this repository's history and
the page opened in a browser, light and dark, screenshot kept under `evidence/day21/t043/`.
After the merge: the Pages run for the merge commit is green and the live page shows the notes.
