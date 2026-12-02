# T-044: the published page explains the product at a glance

**Goal.** A visitor of `https://ubayouski.github.io/tracenotes/` understands in a few seconds
what tracenotes does and that this page is its own output: numbers as tiles, sections told
apart by colour, the long tail of minor sections folded, a short "how this page is made"
strip, and links to the releases and the repository. Still one HTML file, no script.

**Why.** Since T-043 the page shows the notes: 107 entries in 8 sections, one plain list. The
first screen is a paragraph and fifteen feature lines; the 47 `docs` entries and 12
unclassified ones (journals, mostly) take most of the page. The page is the first thing
someone opens from the final submission, and it should carry the idea on its own: release
notes with receipts, written by the product, inside the factory that builds the product.

**Investigation.** Done Dec 2 on `main` at `a9e04e5`, by reading `scripts/build-site.ts`
(`indexHtml`, `entryHtml`, `STYLE`), `src/group.ts` and the live `notes.json`.

- Sections on the live page, in the product's order: Features 15, Bug fixes 23, chore 1, ci 5,
  docs 47, refactor 1, test 3, Unclassified 12. `src/group.ts` gives three sections a fixed
  title ("Breaking changes", "Features", "Bug fixes") plus "Unclassified"; every other
  section title is the commit type as written. So a colour can be chosen for the three fixed
  titles by comparing the title; nothing from the history has to become a class name.
- Folding needs no script: `<details>` and `<summary>` are plain HTML and work under the
  page's policy (`default-src 'none'`, one hashed style). The three fixed sections stay open;
  the others are folded with their count in the summary. Nothing is left out of the page: the
  entry count test of T-043 (entries on the page equal `counts.shown`) stays as it is.
- The numbers for the tiles are in the document: `counts.total`, `counts.shown`,
  `counts.ignored`, and the number of sections.
- A badge for the latest version would need the page build to know the latest release. The
  Pages build runs on a push to `main`; a tag is pushed afterwards, so the page would show the
  release before last until the next push. A fixed link to `<repository>/releases` is always
  right. The link target is built from the checked repository URL, as the others are.
- Every value from the history already goes through `htmlText()`; this ticket adds fixed text
  and numbers only. `STYLE` changes, and with it the hash in the policy, which the build
  computes itself.
- What changed in the ticket: "a version badge linking to the v0.1.0 release" became a link
  to the releases page; folding the minor sections was added after looking at the live
  section sizes.

**Acceptance criteria.**

1. Tiles: commits read, entries shown, commits ignored, sections. The numbers are the
   document's; the line "Built from commit ..." with the linked short SHA stays.
2. Sections titled "Breaking changes", "Features" and "Bug fixes" are open and each has its
   own accent (a class chosen by comparing the title with those three strings; any other
   title gets the neutral class). Every other section is a `<details>` element, closed, whose
   `<summary>` holds the escaped title and the number of entries. Every section shows its
   number of entries.
3. A strip "How this page is made" with three steps: the git history of `main`; tracenotes
   groups it and links every entry; this page, `notes.md` and `notes.json`. One sentence each
   for the two other places the factory runs its product: the commit check on every pull
   request, and the release on a version tag.
4. Links: `notes.md`, `notes.json`, `build.json`, the repository, and `<repository>/releases`.
   Every link target is one of the three files or starts with the repository URL (the T-043
   test for that stays and passes).
5. Nothing of T-043 is weakened: every value from the document goes through `htmlText()`; no
   script, nothing loaded, the policy with the hash of the one style; the number of entry
   elements equals `counts.shown`; the build is deterministic; `notes.json`, `notes.md` and
   `build.json` are byte-identical to before. The existing T-043 tests pass; one may change
   only where it pins markup this ticket replaces, and the ticket's pull request says which.
6. Light and dark, and readable at a narrow width: tiles and steps wrap.
7. Tests, red first, for criteria 1 to 4. `npm run check` passes.
8. `README.md` needs no change unless it describes the page's layout.

**Out of scope.** Any script; search or filters; a version badge that needs the latest release;
an HTML format in the product; changing what the product groups or ignores; the monitors.

**Verification.** `node --test tests/build-site.test.ts` (red before, green after);
`npm run check`; the page built from the real history, opened in a browser light and dark,
screenshots under `evidence/day21/t044/`. After the merge: the Pages run is green and the live
page shows the new layout.
