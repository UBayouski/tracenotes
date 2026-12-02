# T-047: the published page, a visual pass

**Goal.** The published page looks finished: a header with a clear hierarchy, the numbers as
cards, one picture of what the notes are made of, each section as a card (the three main ones
with an edge and a dot in their own colour, the folded ones neutral, as in T-044), the links
as buttons. Still one HTML file with one hashed style, no script, nothing loaded.

**Why.** The human asked for it on Dec 2, after the submission ("let's do it nice and shiny",
and chose "Polish the live page" when asked what was meant). The page is the first link in the
final post. T-044 gave it its structure; its look is a default one: flat rules, system text
sizes, links in a row.

**Investigation.** Done Dec 2 on `main` at `bc9e8da`, by reading `scripts/build-site.ts`
(`STYLE`, `LATEST_STYLE`, `indexHtml`) and `tests/build-site.test.ts`, and the pictures of
T-046 (`evidence/day21/t046/03-page-with-release.png`, `06-page-375-after.png`).

- **What the policy allows.** `default-src 'none'; style-src 'sha256-…'`: one style element,
  no `style` attribute, no font, image or script from anywhere. The test of T-043 also forbids
  `url(` and `<img` in the page. So the look is made of the system font stack, colours,
  gradients written as CSS functions, borders, shadows and spacing. All of that is in `STYLE`;
  the build computes the hash itself.
- **Most of the pass is style only.** Tiles, section heads, entries, the SHA links, the file
  links, the steps and the release line all have a class already. A change of `STYLE` changes
  no markup and no existing test: the hash test reads the style from the page.
- **A proportion needs markup.** A bar showing how many entries are breaking changes,
  features, fixes and the rest cannot take its widths from the style (no `style` attribute).
  An inline `<svg>` can: `x` and `width` of a `<rect>` are plain attributes, not styles, and an
  inline SVG loads nothing. The numbers are in the document: the number of entries of the
  sections titled "Breaking changes", "Features" and "Bug fixes" (the three titles the product
  fixes, as `MAIN_SECTIONS` already compares them), and `counts.shown` minus those. Only
  numbers and fixed words reach the new markup; nothing from a commit message.
- **A page with no entry.** A history of merge commits only builds today (0 entries, 0
  sections). A bar of width 0 would be a broken picture, so the bar and its legend are left
  out then.
- **Tests that pin markup this ticket touches.** One: "a section title from a commit type is
  text, never a class" holds the list of the page's fixed class names. New fixed classes are
  added to that list. No other existing test changes.
- **The release line of T-046** keeps its text and its rule: `LATEST_STYLE` is still added to
  the style only when a release is named, and still starts with `.latest {`.
- **Not checked anywhere:** a screen reader, Firefox, Safari, a real high-contrast session, a
  browser font size other than the default. Criteria 10 to 12 follow from the style rules and
  the specifications, not from a run.
- **Not checkable in a test:** how it looks. It is looked at in pictures: wide and at 375
  pixels, light and dark.

**Acceptance criteria.**

1. Header: a short line above the title, "Release notes with receipts", class `eyebrow`. The
   `<head>` has `<meta name="description">` with one fixed sentence.
2. A bar under the tiles: an inline `<svg class="mix">` with one `<rect>` for each of breaking
   changes, features, bug fixes and other that has at least one entry, in that order. The
   bar is 1000 units wide. The width of a part is its share of the entries in thousandths,
   and never less than 20 (a fiftieth of the bar); the largest part gives up the difference, so
   the parts fill the bar exactly. *(Changed Dec 2 on the pull request by the human's decision
   "Fix it", for review finding 3dd826e3: the widths were the numbers of entries themselves, so
   one entry among hundreds would have been less than a pixel wide.)*
   It has `role="img"` and an `aria-label` that says the same numbers in words. Under it a
   legend, `<ul class="legend">`, with the same groups and numbers. A group with no entry is in
   neither. With no entry at all there is no bar and no legend.
3. The classes of the new markup are fixed names; the list in the T-044 test is extended by
   them and by nothing else.
4. Style: the page keeps light and dark; text against its background keeps a contrast of at
   least 4.5 to 1 for body and muted text in both; links and the fold control show a visible
   focus outline; nothing overflows sideways at 375 pixels.
5. Nothing of T-043, T-044 and T-046 is weakened: no script, nothing loaded, no `style`
   attribute, the policy with the hash of the one style; every value from the history through
   `htmlText()`; the number of entry elements equals `counts.shown`; the build is
   deterministic; `notes.json`, `notes.md` and `build.json` are byte-identical to before.
   Every existing test passes, with the one change named above.
6. Pictures under `evidence/day21/t047/`: wide light, wide dark, 375 pixels light; each looked
   at. `assets/page.png` in the README is replaced by the new wide light picture.
7. `npm run check` passes.

**Added Dec 2 by the human's decision ("apply all"), after a review of the design by two other
models** (Codex and Antigravity through the sparring tool; brief and answers in
`evidence/day21/t047/10-design-review-*`). Each criterion names the fault it answers.

8. A count of one reads in the singular in the bar's label and legend ("1 feature", "1 bug
   fix", "Of 1 entry"). It read "1 features".
9. A link inside running text (the release line, the "Built from commit" line, the commit and
   pull request links of an entry) is underlined at rest, and the commit and pull request
   links have the link colour. They were told from the text around them by colour alone (1.05
   to 1 against the muted text), and a commit link looked like the scope label beside it.
10. The commit link is named "Commit <short sha>" and the pull request link "Pull request
    #<n>" for a screen reader (`aria-label`; the visible text is the end of the name). A
    folded section shows a drawn mark that turns when it opens, not the generated words "show"
    and "hide", which a screen reader could read as part of the name of the control (the mark
    instead of an alternative text: Qodo local review finding abbbd47e). One
    more existing test changes for this: the T-043 test that pins the two links.
11. The text follows the font size the reader has set: no font size in pixels. The tile and
    step grids, the title, a section title and the release line can shrink or wrap, so a large
    font, a long commit type or a long version number cannot push the page sideways.
12. In forced colours (Windows high contrast) the bar and the dots, which would become one
    block or vanish, are left out (the dot of the release line too); the legend with its numbers stays; the scope, commit and
    count labels and the main section cards get a real border.
13. The whole width of a folded card opens it, it reacts to the pointer, and its focus outline
    stays inside the card. The rule that bent the divider of an open section is gone.
14. The grey of "other" has a contrast of at least 3 to 1 against the page and the cards in
    both schemes, and the parts of the bar are separated by a gap of one pixel (two would cover a
    part two pixels wide: Qodo local review finding 778b39e7). The title is weight 700 (800
    picked the black cut of Segoe UI on Windows, letters nearly touching).

Not taken from that review, and why: making the headings of the page one level deeper and
moving the footer out of `main` (both would change markup that tests of T-043 and T-044 pin,
for a gain nobody measured); a print style.

**Out of scope.** Any script; fonts or images; a change to the text of the notes, to the order
of sections or to what is folded; the "Unreleased" title; `notes.md`, `notes.json`,
`build.json`.

**Verification.** `node --test tests/build-site.test.ts` red, then green; `npm run check`; the
page built from the real history with `--release v0.1.0` and captured as in criterion 6;
`notes.json`, `notes.md` and `build.json` of that build compared with a build from `main`.
After the merge: the Pages run is green and the live page is the new one.
