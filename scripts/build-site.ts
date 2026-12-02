#!/usr/bin/env node
/**
 * Site build (T-041, page T-043): the files GitHub Pages serves for this repository, made by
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
import { groupGitLog, notesDocument, parseGitLog, RECORD_SEPARATOR, renderJson, renderMarkdown } from '../src/index.ts';
import type { NotesDocument, NotesEntry } from '../src/index.ts';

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
}

const COMMIT = /^[0-9a-f]{40}$/;
const USAGE = 'Usage: git log --format=<log format> | node scripts/build-site.ts --commit <sha> --repo-url <url> --out <dir>\n';

/** The line break of the page. */
const NEWLINE = String.fromCodePoint(0x0a);

// The one style sheet of the page. The Content-Security-Policy of the page names its hash, so
// no other style and no script can run there, whatever a commit message holds.
const STYLE = `
:root { color-scheme: light dark; --bg: #ffffff; --fg: #1c2024; --muted: #5f6b7a; --line: #e3e7ec; --accent: #0b62d6; --pill: #eef2f7; --warn: #b3261e; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #111418; --fg: #e6e9ed; --muted: #9aa5b1; --line: #262c33; --accent: #6cb0ff; --pill: #1c232b; --warn: #ff8a80; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 46rem; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; }
h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 .5rem; letter-spacing: -.01em; }
h2 { font-size: 1.05rem; margin: 2.25rem 0 .5rem; padding-bottom: .35rem; border-bottom: 1px solid var(--line); }
p { margin: .5rem 0; }
a { color: var(--accent); text-decoration: none; }
a:hover, a:focus { text-decoration: underline; }
code, .sha { font: .85em/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.lead { font-size: 1.1rem; }
.built, .files, footer { color: var(--muted); font-size: .9rem; }
.files a { margin-right: 1rem; white-space: nowrap; }
.release { margin: 2.5rem 0 0; font-size: 1.35rem; font-weight: 600; }
ul { list-style: none; margin: 0; padding: 0; }
.entry { padding: .4rem 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
.entry:last-child { border-bottom: 0; }
.scope { display: inline-block; padding: 0 .45rem; border-radius: .6rem; background: var(--pill); color: var(--muted); font-size: .8rem; }
.sha, .pr { margin-left: .35rem; color: var(--muted); white-space: nowrap; }
.pr { font-size: .85rem; }
.note { margin: .25rem 0 0; padding-left: .75rem; border-left: 3px solid var(--warn); font-size: .9rem; }
footer { margin-top: 3rem; padding-top: 1rem; border-top: 1px solid var(--line); }
`;

/** One backslash, for the visible escapes on the page. */
const BACKSLASH = String.fromCodePoint(0x5c);

// What a reader would not see, or what changes how the line is read: the classes the source
// hygiene check calls invisible (scripts/source-hygiene.ts), and a surrogate without its pair.
// The ordinary space is in the class of spaces and is the one character let through. The last
// two are on that check's list by name: the blank braille pattern, which looks like a space,
// and the replacement character (PR 49 review finding 76a5f9ca).
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zs}\p{Zl}\p{Zp}\p{Cs}\p{Default_Ignorable_Code_Point}\u{2800}\u{fffd}]/u;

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
    : ` <a class="sha" href="${htmlText(source.commitUrl)}">${htmlText(source.shortSha)}</a>`;
  const pr = source.prUrl === null || source.prNumber === null
    ? ''
    : ` <a class="pr" href="${htmlText(source.prUrl)}">#${source.prNumber}</a>`;
  // A wrapped footer has line breaks (LF, or CR LF from a Windows editor). They stay line
  // breaks; everything else in a line is text.
  const notes = entry.breakingNotes
    .map(note => `<p class="note">${note.split(/\r?\n/).map(htmlText).join('<br>')}</p>`)
    .join('');
  return `<li class="entry">${scope}${htmlText(entry.subject)}${sha}${pr}${notes}</li>`;
}

/**
 * The page (T-043): the release notes as HTML, from the document notes.json is printed from.
 *
 * @param notes The notes document for the history being published.
 * @param commit The commit the site is built from, 40 lower-case hex characters.
 * @param repoUrl The checked repository URL.
 * @returns One HTML document with one inline style sheet, no script and nothing loaded from
 *          elsewhere. Every value from the document goes through htmlText. Deterministic.
 */
function indexHtml(notes: NotesDocument, commit: string, repoUrl: string): string {
  const styleHash = createHash('sha256').update(STYLE, 'utf8').digest('base64');
  const { counts } = notes;
  const repo = htmlText(repoUrl);
  const lines = [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'sha256-${styleHash}'; base-uri 'none'; form-action 'none'">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>tracenotes: release notes of this repository</title>',
    `<style>${STYLE}</style>`,
    '</head>',
    '<body>',
    '<main>',
    '<h1>tracenotes</h1>',
    '<p class="lead">Release notes written from git history. tracenotes reads Conventional Commits, groups them into sections and links every entry to the commit it came from.</p>',
    '<p>This page is its output for its own repository, rebuilt on every push to main.</p>',
    `<p class="built">Built from commit <a href="${repo}/commit/${commit}"><code>${commit.slice(0, 7)}</code></a>: ${counts.total} commits, ${counts.shown} shown, ${counts.ignored} ignored (merge commits).</p>`,
    `<p class="files"><a href="notes.md">notes.md</a><a href="notes.json">notes.json</a><a href="build.json">build.json</a><a href="${repo}">repository</a></p>`,
    `<p class="release">${htmlText(notes.title)}</p>`,
  ];
  for (const section of notes.sections) {
    lines.push('<section>', `<h2>${htmlText(section.title)}</h2>`, '<ul>', ...section.entries.map(entryHtml), '</ul>', '</section>');
  }
  lines.push(
    '<footer>',
    '<p>No one wrote this page by hand. A workflow runs tracenotes on the full history of the main branch and publishes what it prints; the same notes are in notes.md and notes.json. The commits of every pull request are checked by tracenotes before they can be merged.</p>',
    '</footer>',
    '</main>',
    '</body>',
    '</html>',
    '',
  );
  return lines.join(NEWLINE);
}

/**
 * Shows a value from the input inside a one-line message: JSON quoting, and every character
 * outside printable ASCII as a `\uXXXX` escape, so the value cannot start a second line.
 */
function shown(value: string): string {
  return JSON.stringify(value).replace(/[^\x20-\x7e]/g, ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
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
  const { stream, commit, repoUrl } = input;
  if (!COMMIT.test(commit)) {
    throw new RangeError(`invalid commit ${shown(commit)}: expected 40 lower-case hex characters`);
  }
  if (stream === '') throw new RangeError('the history has no commit');
  // The framing is checked here, on the stream as received, because the parser is lenient in two
  // places: it drops a record that is only whitespace (T-040) and it reads a last record that
  // has no terminator. Either would let a history through that was not read in full (Qodo local
  // review finding 7cb90af9). `git log` ends every record with the terminator and a line feed.
  // A leading byte order mark is left to the parser, which drops it on purpose (a PowerShell
  // pipe adds one, Day 3); it sits inside the first record and changes no count here.
  const records = stream.split(RECORD_SEPARATOR);
  const tail = records.pop();
  // After the last terminator: nothing, or the one line break `git log` prints, which a Windows
  // shell may have turned into CR LF. The parser reads both (PR 44 review finding f553217c).
  if (records.length === 0 || (tail !== '' && tail !== '\n' && tail !== '\r\n')) {
    throw new RangeError('the history does not end with a record terminator');
  }
  const log = parseGitLog(stream);
  if (log.malformed.length > 0) {
    const first = log.malformed[0]!;
    const noun = log.malformed.length === 1 ? 'record' : 'records';
    throw new RangeError(`the history has ${log.malformed.length} malformed ${noun}; first: ${shown(first.reason)}`);
  }
  if (log.commits.length !== records.length) {
    throw new RangeError(`the history has ${records.length} records but ${log.commits.length} commits`);
  }
  const first = log.commits[0];
  if (first === undefined) throw new RangeError('the history has no commit');
  if (first.sha !== commit) {
    throw new RangeError(`the history starts at ${first.sha}, not at ${commit}`);
  }
  const groups = groupGitLog(log);
  const build = { schemaVersion: 1, commit, commits: log.commits.length };
  return new Map<string, string>([
    ['notes.json', renderJson(groups, { repoUrl })],
    ['notes.md', renderMarkdown(groups, { repoUrl })],
    ['build.json', `${JSON.stringify(build, null, 2)}\n`],
    ['index.html', indexHtml(notesDocument(groups, { repoUrl }), commit, repoUrl)],
  ]);
}

/** The three options of the command, each given exactly once. */
interface Options {
  commit: string;
  repoUrl: string;
  out: string;
}

/** Reads the arguments. Returns the options, or the one-line reason they are not usable. */
function readOptions(argv: string[]): Options | string {
  const names = new Map([['--commit', 'commit'], ['--repo-url', 'repoUrl'], ['--out', 'out']] as const);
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
  const { commit, repoUrl, out } = values;
  if (commit === undefined || repoUrl === undefined || out === undefined) {
    return '--commit, --repo-url and --out are all required';
  }
  if (!COMMIT.test(commit)) return `invalid commit ${shown(commit)}: expected 40 lower-case hex characters`;
  return { commit, repoUrl, out };
}

/** The error's own message on one line; a system error keeps its code. */
function reason(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/[^\x20-\x7e]/g, ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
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
    files = buildSite({ stream, commit: options.commit, repoUrl: options.repoUrl });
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
