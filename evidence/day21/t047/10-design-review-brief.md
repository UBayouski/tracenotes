# Brief: the visual design of the published page

## The question

`scripts/build-site.ts` writes one HTML page that GitHub Pages serves: the release notes of
this repository, made by the tool the repository builds (tracenotes). The working tree
(branch `t-047-page-polish`, uncommitted) holds a new visual design for that page.

1. Is the design sound? Judge hierarchy, spacing, colour, dark mode, a 375-pixel-wide screen,
   and accessibility (contrast, focus, semantics, screen readers, reduced motion, forced
   colours, zoom and text resizing).
2. What concrete improvements are worth making? For each one say what to change (CSS rule or
   markup), why, and how much it matters. Say also what is not worth changing.
3. Does anything in the design break, or risk breaking, in a real browser? (A rule that does
   not do what it seems to, a property with poor support, an overflow, an unreadable state.)

## Hard constraints (not up for debate)

- One HTML file. One inline `<style>` element; the page's Content-Security-Policy names the
  SHA-256 hash of that style: `default-src 'none'; style-src 'sha256-…'; base-uri 'none';
  form-action 'none'`.
- So: no script, no `style` attribute on any element, no font, image or anything else loaded
  from anywhere, no `url(` in the style, no `<img>`. Inline `<svg>` with plain attributes is
  used once (the bar).
- Every value that comes from a commit message goes through `htmlText()`.
- The text of the notes, the order of sections, and which sections are folded are out of scope
  (decided by earlier tickets). So is the "Unreleased" title.

## The evidence

- The ticket: `tickets/T-047-page-polish.md`.
- The code: `scripts/build-site.ts`
  - `LATEST_STYLE`, line 50 (added to the style only when a release is named)
  - `STYLE`, from line 55 (the whole style sheet)
  - `entryHtml`, line 166; `mixHtml`, line 193 (the bar and its legend); `indexHtml`, line 226
    (the whole page markup)
- The tests that pin the markup: `tests/build-site.test.ts` (describes "index.html shows the
  release notes (T-043)", "index.html at a glance (T-044)", "the latest release on the page
  (T-046)", "index.html, the visual pass (T-047)").
- The page as built from the real history of this repository with `--release v0.1.0`:
  `(review folder)/built-index.html` (38 630 bytes; open it or read its markup and style).
- Pictures of that build taken with headless Edge (PNG, in `(review folder)/`):
  - `03-page-wide-light.png`: window 1100 x 1500, light
  - `04-page-wide-dark.png`: the same, dark
  - `05-page-375-light.png`: the page in a 375-pixel-wide frame on a grey backdrop, light
  - `06-page-wide-light-bottom.png`: the lower part of the page (folded sections, the steps,
    the footer). Taken before the three main section cards got their coloured left edge; the
    rest is current.
- Contrast ratios computed for the palette: `(review folder)/contrast.txt`.
- What the real page holds: 164 commits read, 127 entries in 8 sections: Features 18,
  Bug fixes 26, then folded: chore 1, ci 5, docs 60, refactor 1, test 4, Unclassified 12.
  There is no "Breaking changes" section in the real history; the code supports one (red).

## What was checked already, and how

- `npm run check` passes (495 tests, 492 pass, 3 skipped).
- The page was looked at in the four pictures above by the author of the change. It was not
  tested with a screen reader, with keyboard only, in Firefox or Safari, in forced-colours
  mode, at 200 % zoom, or in print.
- Dark mode was captured with Edge's `--force-dark-mode --blink-settings=preferredColorScheme=0`.

## Scope

In scope: the style, the fixed markup of the page, the bar and its legend. Out of scope: the
constraints above, the build and its refusals, the workflow that publishes the page, the
other three files (`notes.json`, `notes.md`, `build.json`).

You have no network. Do not change any file.
