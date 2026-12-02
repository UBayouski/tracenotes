#!/usr/bin/env node
/**
 * Site build (T-041, page T-043, its look T-047): the files GitHub Pages serves for this repository, made by
 * tracenotes from the repository's own history. `.github/workflows/pages.yml` runs it on every push to `main`.
 *
 * Usage: `git log --format='%H%x1f%an%x1f%aI%x1f%B%x1e' | node scripts/build-site.ts
 * --commit <sha> --repo-url <url> --out <dir>`. Makes `<dir>` (it must not exist; its parent
 * must) and writes `notes.json`, `notes.md`, `build.json`
 * and `index.html` into `<dir>`.
 * Exit codes: 0 the files are written, 1 the input was refused and nothing was written, 2 usage.
 *
 * `render` exits 0 on a stream it could not fully read (it counts malformed records) and on a
 * history of one commit, so a plain pipe would publish both. This script refuses them.
 */
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupGitLog, notesDocument, renderJson, renderMarkdown } from '../src/index.ts';
import type { NotesDocument, NotesEntry } from '../src/index.ts';
import { isCommit, readWholeHistory, reason, shown } from './history.ts';

/** The names of the files a build produces, in the order they are written. */
export const SITE_FILES = ['notes.json', 'notes.md', 'build.json', 'index.html'] as const;

/** What a build is made from. */
export interface SiteInput {
  /** A git log stream in the format `tracenotes log` documents, newest commit first. */
  stream: string;
  /** The commit being published: 40 lower-case hex characters, as received. */
  commit: string;
  /** Link base, `https://<host>/<owner>/<repo>`, as `render --repo-url` takes it. */
  repoUrl: string;
  /** The latest release when the page is built, `v<major>.<minor>.<patch>`; the page names it. */
  release?: string | undefined;
}

/** A version tag as the release workflow accepts it. Nothing else reaches the page (T-046). */
const RELEASE_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const USAGE = 'Usage: git log --format=<log format> | node scripts/build-site.ts --commit <sha> --repo-url <url> --out <dir> [--release <tag>]\n';

/** The line break of the page. */
const NEWLINE = String.fromCodePoint(0x0a);

/**
 * Added to the style only when the page names a release, so a page without one keeps its style
 * and its hash. The policy names the hash of what the page carries: STYLE, or STYLE and this.
 */
const LATEST_STYLE = '.latest { display: inline-block; overflow-wrap: anywhere; margin: .75rem 0 0; padding: .35rem .9rem; border: 1px solid var(--line); border-radius: 1.2rem; background: var(--card); box-shadow: var(--shadow); font-size: .9rem; }\n.latest::before { content: ""; display: inline-block; width: .55rem; height: .55rem; margin-right: .5rem; border-radius: 50%; background: var(--feat); }\n.latest a { text-decoration: underline; text-underline-offset: .15em; }\n@media (forced-colors: active) { .latest::before { display: none; } }\n';

// The style sheet of the page (with LATEST_STYLE after it when a release is named). The
// Content-Security-Policy of the page names its hash, so no other style and no script can run
// there, whatever a commit message holds.
const STYLE = `
:root { color-scheme: light dark; --bg: #f7f9fb; --card: #ffffff; --fg: #14181d; --muted: #566270; --line: #e1e6ec; --accent: #0b5fd0; --pill: #edf1f6; --warn: #b3261e; --feat: #1a7f37; --fix: #0b5fd0; --other: #768390; --glow: #dce9fb; --shadow: 0 1px 2px rgba(16, 24, 40, .05), 0 6px 18px rgba(16, 24, 40, .05); }
@media (prefers-color-scheme: dark) {
  :root { --bg: #0d1014; --card: #151a20; --fg: #e8ebef; --muted: #9aa6b3; --line: #252c34; --accent: #6cb0ff; --pill: #1d252e; --warn: #ff8a80; --feat: #56d364; --fix: #6cb0ff; --other: #6e7c8c; --glow: #13243c; --shadow: 0 1px 2px rgba(0, 0, 0, .4); }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg) linear-gradient(180deg, var(--glow), var(--bg) 24rem) no-repeat; color: var(--fg); font: 1rem/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-text-size-adjust: 100%; }
main { max-width: 50rem; margin: 0 auto; padding: 3.5rem 1.25rem 4rem; }
.eyebrow { margin: 0 0 .6rem; color: var(--accent); font: 600 .75rem/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .14em; text-transform: uppercase; }
h1 { font-size: clamp(2.4rem, 7vw, 3.4rem); font-weight: 700; line-height: 1.05; margin: 0 0 1rem; letter-spacing: -.025em; overflow-wrap: anywhere; }
h2 { font-size: 1.05rem; margin: 0; min-width: 0; overflow-wrap: anywhere; }
p { margin: .5rem 0; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
.built a, .entry a { text-decoration: underline; text-underline-offset: .15em; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
a:focus-visible { border-radius: .25rem; }
code, .sha { font: .85em/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
ul { list-style: none; margin: 0; padding: 0; }
.lead { max-width: 40rem; font-size: 1.2rem; line-height: 1.5; }
.lead + p { color: var(--muted); }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr)); gap: .75rem; margin: 2rem 0 1rem; }
.tiles li { padding: .9rem 1.1rem; border: 1px solid var(--line); border-radius: .8rem; background: var(--card); box-shadow: var(--shadow); color: var(--muted); font-size: .85rem; }
.tiles b { display: block; color: var(--fg); font-size: 2rem; font-weight: 700; line-height: 1.15; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.k-breaking { --k: var(--warn); }
.k-features { --k: var(--feat); }
.k-fixes { --k: var(--fix); }
.k-other { --k: var(--other); }
.mix { display: block; width: 100%; height: .75rem; margin: 1.25rem 0 .6rem; border-radius: .375rem; overflow: hidden; }
.mix rect { fill: var(--k); stroke: var(--bg); stroke-width: 1px; vector-effect: non-scaling-stroke; }
.legend { display: flex; flex-wrap: wrap; gap: .25rem 1.25rem; margin: 0 0 1.25rem; color: var(--muted); font-size: .85rem; }
.legend li::before { content: ""; display: inline-block; width: .6rem; height: .6rem; margin-right: .4rem; border-radius: 50%; background: var(--k); }
.legend b { color: var(--fg); font-variant-numeric: tabular-nums; }
.built, .files, footer { color: var(--muted); font-size: .9rem; }
.files { display: flex; flex-wrap: wrap; gap: .5rem; margin: 1rem 0 0; }
.files a { padding: .3rem .8rem; border: 1px solid var(--line); border-radius: 1rem; background: var(--card); white-space: nowrap; }
.files a:hover { border-color: var(--accent); text-decoration: none; }
.release { margin: 3rem 0 1rem; font-size: 1.5rem; font-weight: 700; letter-spacing: -.01em; }
section, details { margin: 0 0 1rem; padding: 0 1.1rem; border: 1px solid var(--line); border-radius: .8rem; background: var(--card); box-shadow: var(--shadow); }
section.breaking { box-shadow: inset 4px 0 0 var(--warn), var(--shadow); }
section.features { box-shadow: inset 4px 0 0 var(--feat), var(--shadow); }
section.fixes { box-shadow: inset 4px 0 0 var(--fix), var(--shadow); }
details { padding: 0; }
details > ul { padding: 0 1.1rem; }
.head, summary { display: flex; align-items: center; gap: .6rem; padding: .85rem 0; }
.head { border-bottom: 1px solid var(--line); }
.head::before, summary::before { content: ""; flex: none; width: .65rem; height: .65rem; border-radius: 50%; background: var(--other); }
.breaking .head::before { background: var(--warn); }
.features .head::before { background: var(--feat); }
.fixes .head::before { background: var(--fix); }
summary { padding: .85rem 1.1rem; cursor: pointer; list-style: none; color: var(--muted); }
summary:hover { color: var(--fg); }
summary:focus-visible { outline-offset: -3px; border-radius: .7rem; }
summary::-webkit-details-marker { display: none; }
summary::after { content: ""; flex: none; width: .5rem; height: .5rem; margin: 0 .25rem .2rem auto; border-right: 2px solid; border-bottom: 2px solid; transform: rotate(45deg); }
details[open] summary { border-bottom: 1px solid var(--line); }
details[open] summary::after { margin-bottom: -.2rem; transform: rotate(-135deg); }
.count { flex: none; padding: .05rem .55rem; border-radius: .7rem; background: var(--pill); color: var(--muted); font-size: .8rem; font-variant-numeric: tabular-nums; }
.entry { padding: .6rem 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
.entry:last-child { border-bottom: 0; }
.scope { display: inline-block; padding: 0 .5rem; border-radius: .6rem; background: var(--pill); color: var(--muted); font-size: .8rem; }
.sha, .pr { color: var(--accent); white-space: nowrap; }
.sha { padding: .1rem .4rem; border-radius: .35rem; background: var(--pill); }
.pr { padding: .1rem .35rem; font-size: .85rem; }
.note { margin: .35rem 0 0; padding-left: .75rem; border-left: 3px solid var(--warn); font-size: .9rem; }
footer { margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid var(--line); }
.made { margin: 0 0 .75rem; color: var(--fg); font-weight: 700; font-size: 1rem; }
.steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); gap: .75rem; margin: 0 0 1.25rem; padding: 0; list-style: none; counter-reset: step; }
.steps li { padding: .9rem 1.1rem; border: 1px solid var(--line); border-radius: .8rem; background: var(--card); counter-increment: step; }
.steps li::before { content: counter(step); display: block; width: 1.6rem; height: 1.6rem; margin-bottom: .5rem; border-radius: 50%; background: var(--accent); color: var(--card); text-align: center; line-height: 1.6rem; font-weight: 700; }
.steps b { color: var(--fg); }
@media (forced-colors: active) {
  .mix, .legend li::before, .head::before, summary::before { display: none; }
  .scope, .sha, .count { border: 1px solid CanvasText; }
  .steps li::before { border: 1px solid CanvasText; }
  section.breaking, section.features, section.fixes { border-left: 4px solid CanvasText; }
}
`;

/**
 * The icon of the page (T-048): the three bars of the page on a dark tile. Fixed text, the
 * same for every history. It is written into the page as a data: URL, so the page still asks
 * the network for nothing; the policy allows data: images for it and for nothing else.
 */
const ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
  '<rect width="32" height="32" rx="7" fill="#14181d"/>' +
  '<rect x="7" y="8" width="18" height="4" rx="2" fill="#56d364"/>' +
  '<rect x="7" y="14" width="13" height="4" rx="2" fill="#6cb0ff"/>' +
  '<rect x="7" y="20" width="8" height="4" rx="2" fill="#9aa6b3"/>' +
  '</svg>';

/** The icon as a URL. Percent-encoded: no quote, angle bracket or space is left in it. */
const ICON_HREF = `data:image/svg+xml,${encodeURIComponent(ICON_SVG).replace(/'/g, '%27')}`;

/** One backslash, for the visible escapes on the page. */
const BACKSLASH = String.fromCodePoint(0x5c);

// What a reader would not see, or what changes how the line is read: the classes the source
// hygiene check calls invisible (scripts/source-hygiene.ts), and a surrogate without its pair.
// The ordinary space is in the class of spaces and is the one character let through. The last
// two are on that check's list by name: the blank braille pattern, which looks like a space,
// and the replacement character (PR 49 review finding 76a5f9ca).
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zs}\p{Zl}\p{Zp}\p{Cs}\p{Default_Ignorable_Code_Point}\u{2800}\u{fffd}]/u;

/**
 * The sections the product titles itself, in its order: the class that gives each card its
 * accent, and for the bar (T-047) its class and the word for one entry and for several. One
 * list for both. A commit type cannot give a section one of these titles: a type is lower-cased
 * and has no space (src/commit.ts).
 */
const MAIN_SECTIONS = new Map([
  ['Breaking changes', { accent: 'breaking', bar: 'k-breaking', one: 'breaking', several: 'breaking' }],
  ['Features', { accent: 'features', bar: 'k-features', one: 'feature', several: 'features' }],
  ['Bug fixes', { accent: 'fixes', bar: 'k-fixes', one: 'bug fix', several: 'bug fixes' }],
]);

/** A code point as visible text: backslash, "u" and four hex digits, or more of them in braces. */
function visible(code: number): string {
  const hex = code.toString(16);
  return code > 0xffff ? `${BACKSLASH}u{${hex}}` : `${BACKSLASH}u${hex.padStart(4, '0')}`;
}

/**
 * Makes a value from the history safe to write into the page, as text or as a double-quoted
 * attribute value.
 *
 * @returns The value with the five characters HTML reads as markup (ampersand, angle brackets,
 *          both quotes) as character references, and every invisible character (controls,
 *          format characters such as direction marks and zero width characters, every space
 *          but the ordinary one, line and paragraph separators, a lone surrogate) as visible
 *          text. Read by code point. A line break is such a character too: a caller that wants
 *          lines splits first.
 */
export function htmlText(value: string): string {
  let out = '';
  for (const ch of value) {
    if (ch === '&') out += '&amp;';
    else if (ch === '<') out += '&lt;';
    else if (ch === '>') out += '&gt;';
    else if (ch === '"') out += '&quot;';
    else if (ch === "'") out += '&#39;';
    else if (ch !== ' ' && HIDDEN.test(ch)) out += visible(ch.codePointAt(0)!);
    else out += ch;
  }
  return out;
}

function entryHtml(entry: NotesEntry): string {
  const { source } = entry;
  const scope = entry.scope === null ? '' : `<span class="scope">${htmlText(entry.scope)}</span> `;
  const sha = source.commitUrl === null
    ? ` <code>${htmlText(source.shortSha)}</code>`
    : ` <a class="sha" href="${htmlText(source.commitUrl)}" aria-label="Commit ${htmlText(source.shortSha)}">${htmlText(source.shortSha)}</a>`;
  const pr = source.prUrl === null || source.prNumber === null
    ? ''
    : ` <a class="pr" href="${htmlText(source.prUrl)}" aria-label="Pull request #${source.prNumber}">#${source.prNumber}</a>`;
  // A wrapped footer has line breaks (LF, or CR LF from a Windows editor). They stay line
  // breaks; everything else in a line is text.
  const notes = entry.breakingNotes
    .map(note => `<p class="note">${note.split(/\r?\n/).map(htmlText).join('<br>')}</p>`)
    .join('');
  return `<li class="entry">${scope}${htmlText(entry.subject)}${sha}${pr}${notes}</li>`;
}

/**
 * The bar under the tiles (T-047): what the entries are, as one inline picture and a legend.
 *
 * @returns The lines of the bar and its legend; none when the notes have no entry. The widths
 *          are shares of the entries: an attribute of the picture, since the policy of the page
 *          allows no style attribute. The label and the legend carry the true numbers. Only
 *          numbers and fixed words are written.
 */
const MIX_WIDTH = 1000;
const MIX_LEAST = 20;

function mixHtml(notes: NotesDocument): string[] {
  const entriesOf = (title: string) => notes.sections
    .filter(section => section.title === title)
    .reduce((sum, section) => sum + section.entries.length, 0);
  const total = notes.sections.reduce((sum, section) => sum + section.entries.length, 0);
  const groups: Array<{ cls: string; words: string; n: number }> = [...MAIN_SECTIONS].map(([title, { bar, one, several }]) => {
    const n = entriesOf(title);
    return { cls: bar, words: n === 1 ? one : several, n };
  });
  groups.push({ cls: 'k-other', words: 'other', n: total - groups.reduce((sum, group) => sum + group.n, 0) });
  const present = groups.filter(group => group.n > 0);
  if (present.length === 0) return [];
  // A part is its share of the entries in thousandths of the bar, and never less than
  // MIX_LEAST: one entry among hundreds would otherwise be less than a pixel wide (PR 62 review
  // finding 3dd826e3). The largest part gives up what the small ones take and what rounding
  // leaves, so the parts fill the bar exactly. With at most four parts the largest is a quarter
  // of the bar or more and cannot fall below the least.
  const widths = present.map(group => Math.max(MIX_LEAST, Math.round(group.n * MIX_WIDTH / total)));
  const largest = present.reduce((best, group, i) => (group.n > present[best]!.n ? i : best), 0);
  widths[largest]! += MIX_WIDTH - widths.reduce((sum, width) => sum + width, 0);
  let x = 0;
  const rects = present.map((group, i) => {
    const rect = `<rect class="${group.cls}" x="${x}" width="${widths[i]}" height="1"/>`;
    x += widths[i]!;
    return rect;
  });
  const label = `Of ${total} ${total === 1 ? 'entry' : 'entries'}: ${present.map(group => `${group.n} ${group.words}`).join(', ')}`;
  return [
    `<svg class="mix" viewBox="0 0 ${MIX_WIDTH} 1" preserveAspectRatio="none" role="img" aria-label="${label}">${rects.join('')}</svg>`,
    '<ul class="legend">',
    ...present.map(group => `<li class="${group.cls}"><b>${group.n}</b> ${group.words}</li>`),
    '</ul>',
  ];
}

/**
 * The page (T-043): the release notes as HTML, from the document notes.json is printed from.
 *
 * @param notes The notes document for the history being published.
 * @param commit The commit the site is built from, 40 lower-case hex characters.
 * @param repoUrl The checked repository URL.
 * @returns One HTML document with one inline style sheet, its icon inside it, no script and
 *          nothing loaded from elsewhere. Every value from the document goes through htmlText. Deterministic.
 */
function indexHtml(notes: NotesDocument, commit: string, repoUrl: string, release?: string): string {
  const style = release === undefined ? STYLE : STYLE + LATEST_STYLE;
  const styleHash = createHash('sha256').update(style, 'utf8').digest('base64');
  const { counts } = notes;
  const repo = htmlText(repoUrl);
  const lines = [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    // img-src data: is there for the icon alone, and it is a standing permission: an <img>, a
    // url( in the style or a second icon link could use it without a change here. The tests
    // forbid all three (tests/build-site.test.ts, "the page runs no script and loads nothing").
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'sha256-${styleHash}'; base-uri 'none'; form-action 'none'">`,
    `<link rel="icon" type="image/svg+xml" href="${ICON_HREF}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>tracenotes: release notes of this repository</title>',
    '<meta name="description" content="The release notes of the tracenotes repository, written by tracenotes from its own git history. Every entry links to its commit.">',
    `<style>${style}</style>`,
    '</head>',
    '<body>',
    '<main>',
    '<p class="eyebrow">Release notes with receipts</p>',
    '<h1>tracenotes</h1>',
    '<p class="lead">Release notes written from git history. tracenotes reads Conventional Commits, groups them into sections and links every entry to the commit it came from.</p>',
    '<p>This page is its output for its own repository, rebuilt on every push to main.</p>',
    // The tag was checked against RELEASE_TAG, so it is safe in a URL; it is escaped all the same.
    ...(release === undefined ? [] : [
      `<p class="latest">Latest release when this page was built: <a href="${repo}/releases/tag/${htmlText(release)}">${htmlText(release)}</a>. tracenotes decided its number and wrote its notes.</p>`,
    ]),
    '<ul class="tiles">',
    `<li><b>${counts.total}</b> commits read</li>`,
    `<li><b>${counts.shown}</b> entries shown</li>`,
    `<li><b>${counts.ignored}</b> commits ignored</li>`,
    `<li><b>${notes.sections.length}</b> sections</li>`,
    '</ul>',
    ...mixHtml(notes),
    `<p class="built">Built from commit <a href="${repo}/commit/${commit}"><code>${commit.slice(0, 7)}</code></a>. Ignored: commits whose message starts with &quot;Merge &quot;. Every other commit is an entry below.</p>`,
    `<p class="files"><a href="notes.md">notes.md</a> <a href="notes.json">notes.json</a> <a href="build.json">build.json</a> <a href="${repo}/releases">releases</a> <a href="${repo}">repository</a></p>`,
    `<p class="release">${htmlText(notes.title)}</p>`,
  ];
  for (const section of notes.sections) {
    const title = `<h2>${htmlText(section.title)}</h2><span class="count">${section.entries.length}</span>`;
    const entries = ['<ul>', ...section.entries.map(entryHtml), '</ul>'];
    // The accent is chosen by comparing the title with the product's three fixed titles. A
    // title that is a commit type as written is text only and never becomes a class (T-044).
    const accent = MAIN_SECTIONS.get(section.title)?.accent;
    if (accent === undefined) {
      // Folded, not left out: the entries are in the page and open without a script.
      lines.push('<details class="minor">', `<summary>${title}</summary>`, ...entries, '</details>');
    } else {
      lines.push(`<section class="${accent}">`, `<div class="head">${title}</div>`, ...entries, '</section>');
    }
  }
  lines.push(
    '<footer>',
    '<p class="made">How this page is made</p>',
    '<ol class="steps">',
    '<li><b>The git history</b> of the main branch: every commit, read in full.</li>',
    '<li><b>tracenotes</b> groups the commits into sections and links every entry to its commit.</li>',
    '<li><b>This page</b>, notes.md and notes.json are what it prints. No one writes them by hand.</li>',
    '</ol>',
    '<p>The factory that builds tracenotes runs it in two more places. The commits of every pull request are checked by tracenotes before they can be merged. And a version tag becomes a release only when it is the version tracenotes computes from the commits since the last release.</p>',
    '</footer>',
    '</main>',
    '</body>',
    '</html>',
    '',
  );
  return lines.join(NEWLINE);
}

/**
 * Builds the site in memory.
 *
 * @param input The stream, the commit it must start at and the link base. Nothing is trimmed.
 * @returns File name to content, one entry per name in `SITE_FILES`. `notes.json` and
 *          `notes.md` are what `tracenotes render` prints for the same stream and URL;
 *          `build.json` holds the commit and the number of commits and no time, so one commit
 *          always gives the same files.
 * @throws RangeError when the commit is not 40 lower-case hex characters, the URL is one
 *         `render` rejects, the stream is empty, does not end with a record terminator (and at
 *         most one line feed after it), has a malformed record or a record that is not a commit,
 *         or its first commit is not `input.commit`.
 */
export function buildSite(input: SiteInput): Map<string, string> {
  const { stream, commit, repoUrl, release } = input;
  if (release !== undefined && !RELEASE_TAG.test(release)) {
    throw new RangeError(`invalid release ${shown(release)}: expected v<major>.<minor>.<patch>`);
  }
  // The checks a published history must pass live in scripts/history.ts, shared with the
  // release (T-025).
  const log = readWholeHistory(stream, commit);
  const groups = groupGitLog(log);
  const build = { schemaVersion: 1, commit, commits: log.commits.length };
  return new Map<string, string>([
    ['notes.json', renderJson(groups, { repoUrl })],
    ['notes.md', renderMarkdown(groups, { repoUrl })],
    ['build.json', `${JSON.stringify(build, null, 2)}\n`],
    ['index.html', indexHtml(notesDocument(groups, { repoUrl }), commit, repoUrl, release)],
  ]);
}

/** The options of the command, each given at most once; `release` is the optional one. */
interface Options {
  commit: string;
  repoUrl: string;
  out: string;
  release?: string;
}

/** Reads the arguments. Returns the options, or the one-line reason they are not usable. */
function readOptions(argv: string[]): Options | string {
  const names = new Map([['--commit', 'commit'], ['--repo-url', 'repoUrl'], ['--out', 'out'], ['--release', 'release']] as const);
  const values: Partial<Options> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const arg = argv[i]!;
    const key = names.get(arg as '--commit');
    if (key === undefined) return `unknown option ${shown(arg)}`;
    if (values[key] !== undefined) return `${arg} given twice`;
    const value = argv[i + 1];
    if (value === undefined) return `${arg} needs a value`;
    values[key] = value;
  }
  const { commit, repoUrl, out, release } = values;
  if (commit === undefined || repoUrl === undefined || out === undefined) {
    return '--commit, --repo-url and --out are all required';
  }
  if (!isCommit(commit)) return `invalid commit ${shown(commit)}: expected 40 lower-case hex characters`;
  return release === undefined ? { commit, repoUrl, out } : { commit, repoUrl, out, release };
}

/**
 * The command. Reads the stream from `stdin` as strict UTF-8, builds, then writes.
 *
 * @param write Writes one file; the tests pass one that fails.
 * @returns The exit code and the text for stderr. The output directory must not exist and its
 *          parent must: the run makes the directory itself, complete or not at all. A failed
 *          run leaves nothing behind.
 */
export function main(
  argv: string[],
  stdin: Uint8Array,
  write: (file: string, text: string) => void = writeFileSync,
): { code: number; stderr: string } {
  const options = readOptions(argv);
  if (typeof options === 'string') return { code: 2, stderr: `error: ${options}\n\n${USAGE}` };

  let files: Map<string, string>;
  try {
    let stream: string;
    try {
      stream = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(stdin);
    } catch {
      throw new RangeError('the history on stdin is not valid UTF-8');
    }
    files = buildSite({ stream, commit: options.commit, repoUrl: options.repoUrl, release: options.release });
  } catch (error) {
    return { code: 1, stderr: `error: ${reason(error)}\n` };
  }

  // One call both checks that the path is free and takes it: `mkdir` without `recursive` fails
  // when anything is there, a link to nothing included, and makes no parent. There is no moment
  // between a check and a use, and what the call made is this run's own, so a failed run may
  // remove it whole (Qodo local review findings c03742ea, afdf2ca4, 51e2696c; PR 44 review
  // finding 7ab639c8, which the earlier check-then-rename had left open).
  const out = path.resolve(options.out);
  try {
    mkdirSync(out);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      return { code: 1, stderr: `error: output directory ${shown(options.out)} already exists\n` };
    }
    return { code: 1, stderr: `error: cannot write to ${shown(options.out)}: ${reason(error)}\n` };
  }
  try {
    // The modes are set, not left to the umask of the caller: GitHub Pages refuses an artifact
    // whose directory or files others cannot read, and a site is public anyway (Qodo local
    // review finding 723eb8cd, PR 44 review finding da4c1646). Windows ignores these bits.
    chmodSync(out, 0o755);
    for (const name of SITE_FILES) {
      const file = path.join(out, name);
      write(file, files.get(name)!);
      chmodSync(file, 0o644);
    }
  } catch (error) {
    // Best effort: a failure to clean up must not hide the first error.
    try { rmSync(out, { recursive: true, force: true }); } catch { /* reported below */ }
    return { code: 1, stderr: `error: cannot write to ${shown(options.out)}: ${reason(error)}\n` };
  }
  return { code: 0, stderr: '' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const chunks: Uint8Array[] = [];
  if (!process.stdin.isTTY) for await (const chunk of process.stdin) chunks.push(chunk as Uint8Array);
  const result = main(process.argv.slice(2), Buffer.concat(chunks));
  process.stderr.write(result.stderr);
  process.exitCode = result.code;
}
