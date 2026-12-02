# T-048: the published page has a favicon

**Goal.** A browser tab showing the published page has an icon of its own: the three bars of
the page (green, blue, grey) on a dark tile. The icon is inside the page; the page still asks
the network for nothing.

**Why.** The human asked for it on Dec 2 after the visual pass (T-047): "can we add favicon?".
Without one a tab shows the browser's blank icon, and the browser asks the site's root for
`/favicon.ico`, which belongs to another address than this page.

**Investigation.** Done Dec 2 on `main` at `daaa92d`, by reading `scripts/build-site.ts`
(`indexHtml`) and `tests/build-site.test.ts`.

- **The policy forbids it today.** The page carries `default-src 'none'; style-src
  'sha256-…'; base-uri 'none'; form-action 'none'`. A favicon is fetched as an image; with no
  `img-src`, `default-src 'none'` applies and every icon is refused, a `data:` one included.
- **Two ways to allow one, and the human's choice.** (a) `img-src 'self'` and a fifth file
  `favicon.svg`: the page then loads one thing from its own site. (b) `img-src data:` and the
  icon written into the page as a `data:` URL: no fifth file, no request at all, but the
  policy then lets any `data:` image through. The agent laid out both; the human chose (b),
  "unless any concerns".
- **What (b) opens, looked at.** `img-src data:` matters only where an image can be named: an
  `<img>`, an SVG `<image>`, a CSS `url(…)`, another `<link rel="icon">`. The page has none of
  the first three and tests forbid them (`<img`, `url(` in the T-043 test; the style of T-047
  has no `url(`). Every value from the history goes through `htmlText()`, so a commit message
  cannot add an element. A `data:` image runs no script in an image context. No concern found
  that speaks against (b).
- **The icon is fixed text.** One SVG of four rectangles, written in the script, the same for
  every history. Percent-encoded, so the `href` holds no quote and no angle bracket. No script,
  no link and no reference to anything outside in it.
- **Tests that pin what this ticket changes.** Two, both in the T-043 block: "the page runs no
  script and loads nothing" forbids any `<link` and pins the policy text; "every link goes to
  one of the three files or below the repository URL" reads every `href` of the page. Both
  change: the first allows exactly the one icon link and pins the new policy; the second keeps
  its rule for every `href` but that one. No other existing test changes.
- **Browsers.** An SVG icon in a `data:` URL is shown by Chrome, Edge and Firefox. Safari's
  support for SVG icons is not known to the agent for every version; where it is missing, the
  tab stays as it is today. Not checked in any browser but headless Edge, which shows no tab.

**Acceptance criteria.**

1. The `<head>` has one `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,…">`,
   after the policy. It is the only `<link>` of the page.
2. The icon is one SVG, `viewBox="0 0 32 32"`: a dark rounded tile and three bars. Decoded, it
   is well-formed, has only `<svg>` and `<rect>` elements, and holds no script, no `href`, no
   style and no address but the SVG namespace. Its `href` holds no `"`, `<`, `>` or space.
3. The policy is `default-src 'none'; img-src data:; style-src 'sha256-…'; base-uri 'none';
   form-action 'none'`: `img-src` allows `data:` and nothing else.
4. The icon is the same for every history, release or not.
5. Nothing else is weakened: no script, no `<img>`, no `url(`, no `style` attribute; every
   `href` but the icon's goes to one of the three files or below the repository URL; the page
   is deterministic; `notes.json`, `notes.md` and `build.json` are byte-identical to before;
   the site is still four files.
6. `npm run check` passes.

**Out of scope.** A `favicon.ico` or PNG fallback; an icon that changes with the colour scheme;
`apple-touch-icon` and a web manifest; a social preview image.

**Verification.** `node --test tests/build-site.test.ts` red, then green; `npm run check`; the
icon saved as a file and looked at as a picture, large and at 32 and 16 pixels; the real
history built and the three data files compared with a build from `main`. After the merge:
the live page in a browser tab shows the icon (looked at by the human).
