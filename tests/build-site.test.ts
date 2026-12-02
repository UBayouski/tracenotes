import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildSite, main, SITE_FILES } from '../scripts/build-site.ts';

// tickets/T-041-publish-own-notes.md
// The site is what tracenotes prints for the repository's own history, plus the commit it was
// built from. The build refuses anything it could not fully read instead of publishing it.
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repoRoot, 'scripts', 'build-site.ts');
const cli = path.join(repoRoot, 'src', 'cli.ts');
const repoUrl = 'https://github.com/example/project';
const head = 'a'.repeat(40);
const older = 'b'.repeat(40);

const record = (sha: string, message: string) => `${sha}\u001fAda\u001f2026-11-27T10:00:00+00:00\u001f${message}\u001e\n`;
const stream = record(head, 'feat(render): add a thing (#7)') + record(older, 'fix: mend a thing');

function run(file: string, args: string[], input: string) {
  return spawnSync(process.execPath, [file, ...args], { input, encoding: 'utf8' });
}

function inTempDir(body: (dir: string) => void): void {
  const dir = mkdtempSync(path.join(tmpdir(), 'tracenotes-site-'));
  try {
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('buildSite', () => {
  test('produces the four files, the notes exactly as render prints them (criterion 1)', () => {
    const files = buildSite({ stream, commit: head, repoUrl });
    assert.deepEqual([...files.keys()].sort(), [...SITE_FILES].sort());
    assert.deepEqual([...SITE_FILES].sort(), ['build.json', 'index.html', 'notes.json', 'notes.md']);

    const json = run(cli, ['render', '--format', 'json', '--repo-url', repoUrl], stream);
    const markdown = run(cli, ['render', '--format', 'markdown', '--repo-url', repoUrl], stream);
    assert.equal(json.status, 0);
    assert.equal(markdown.status, 0);
    assert.equal(files.get('notes.json'), json.stdout);
    assert.equal(files.get('notes.md'), markdown.stdout);
  });

  test('build.json names the commit and the number of commits, and no time (criterion 3)', () => {
    const files = buildSite({ stream, commit: head, repoUrl });
    assert.equal(files.get('build.json'), `${JSON.stringify({ schemaVersion: 1, commit: head, commits: 2 }, null, 2)}\n`);
    assert.deepEqual(buildSite({ stream, commit: head, repoUrl }), files);
  });

  test('index.html links the three files and the repository (T-043 criterion 5)', () => {
    const page = buildSite({ stream, commit: head, repoUrl }).get('index.html')!;
    for (const name of ['notes.json', 'notes.md', 'build.json']) assert.ok(page.includes(`href="${name}"`), name);
    assert.ok(page.includes(`href="${repoUrl}"`));
    assert.ok(page.includes('<meta name="viewport" content="width=device-width, initial-scale=1">'));
    assert.ok(page.includes('prefers-color-scheme: dark'));
  });

  test('refuses a stream without a commit (criterion 2)', () => {
    assert.throws(() => buildSite({ stream: '', commit: head, repoUrl }), /no commit/);
  });

  test('refuses a stream with a malformed record (criterion 2)', () => {
    const broken = stream + 'not a record\u001e\n';
    assert.throws(() => buildSite({ stream: broken, commit: head, repoUrl }), /1 malformed record/);
  });

  test('refuses a stream that does not start at the commit being published (criterion 2)', () => {
    assert.throws(
      () => buildSite({ stream, commit: older, repoUrl }),
      new RegExp(`starts at ${head}, not at ${older}`),
    );
  });

  // Qodo local review finding 7cb90af9: the parser drops a whitespace-only record (T-040) and reads
  // a last record without its terminator, so "no malformed record" did not mean "all of it read".
  test('refuses a stream whose records are not all commits (criterion 2)', () => {
    const [first, second] = [record(head, 'feat: a'), record(older, 'fix: b')];
    for (const blank of [' ', '\n', '\t\n', '']) {
      const extra = `${blank}\u001e\n`;
      for (const framed of [extra + first + second, first + extra + second, first + second + extra]) {
        assert.throws(() => buildSite({ stream: framed, commit: head, repoUrl }), /1 malformed record; first: "empty record"/, JSON.stringify(framed));
      }
    }
  });

  test('refuses a stream that does not end with a terminated record (criterion 2)', () => {
    const cut = stream.slice(0, stream.lastIndexOf('\u001e'));
    for (const tail of [cut, `${stream}x`, `${stream}\n`, `${stream} `]) {
      assert.throws(() => buildSite({ stream: tail, commit: head, repoUrl }), /does not end with a record terminator/, JSON.stringify(tail));
    }
    assert.equal(buildSite({ stream: stream.replace(/\n$/, ''), commit: head, repoUrl }).size, 4);
  });

  // Qodo PR 44 review finding f553217c: the parser reads a stream whose line feeds a Windows
  // shell turned into CR LF; the build has to read the same framing, not a narrower one.
  test('a stream with CR LF after every record builds like the one with LF (criterion 2)', () => {
    const windows = stream.replaceAll('\u001e\n', '\u001e\r\n');
    assert.notEqual(windows, stream);
    assert.deepEqual(buildSite({ stream: windows, commit: head, repoUrl }), buildSite({ stream, commit: head, repoUrl }));
    assert.throws(() => buildSite({ stream: `${stream}\r`, commit: head, repoUrl }), /does not end with a record terminator/);
  });

  test('refuses a repository URL that render rejects (criterion 2)', () => {
    assert.throws(() => buildSite({ stream, commit: head, repoUrl: `${repoUrl}.git` }), /invalid repoUrl/);
  });

  test('refuses a commit that is not 40 lower-case hex characters, as received (criterion 2)', () => {
    for (const commit of [` ${head}`, `${head}\n`, head.toUpperCase(), head.slice(1), '']) {
      assert.throws(() => buildSite({ stream, commit, repoUrl }), /invalid commit/, JSON.stringify(commit));
    }
  });
});

// tickets/T-043-presentable-page.md
// The page shows the notes: built from the same document as notes.json, every value escaped.
describe('index.html shows the release notes (T-043)', () => {
  const page = (s: string, commit: string) => buildSite({ stream: s, commit, repoUrl }).get('index.html')!;
  const count = (text: string, part: string) => text.split(part).length - 1;
  const ch = (code: number) => String.fromCodePoint(code);

  test('it shows the commit, the counts, every section and every entry with its links (criteria 1, 2)', () => {
    const html = page(stream, head);
    const notes = JSON.parse(buildSite({ stream, commit: head, repoUrl }).get('notes.json')!);

    assert.ok(html.includes(`<a href="${repoUrl}/commit/${head}"><code>${head.slice(0, 7)}</code></a>`), 'the commit the page was built from');
    // T-044 moved the counts from this sentence into tiles (tested below).
    assert.ok(html.includes('<li><b>2</b> commits read</li>'));
    assert.deepEqual(
      [...html.matchAll(/<h2>([^<]*)<\/h2>/g)].map(m => m[1]),
      notes.sections.map((s: { title: string }) => s.title),
    );
    assert.equal(count(html, '<li class="entry">'), notes.counts.shown);
    assert.ok(html.includes('<span class="scope">render</span> add a thing'));
    assert.ok(html.includes(`<a class="sha" href="${repoUrl}/commit/${head}">${head.slice(0, 7)}</a>`));
    assert.ok(html.includes(`<a class="pr" href="${repoUrl}/pull/7">#7</a>`));
    assert.ok(html.includes(`<a class="sha" href="${repoUrl}/commit/${older}">${older.slice(0, 7)}</a>`));
  });

  test('an entry without a scope has no scope element, one without a pull request no such link (criterion 1)', () => {
    const html = page(record(older, 'fix: mend a thing'), older);
    assert.equal(count(html, 'class="scope"'), 0);
    assert.equal(count(html, 'class="pr"'), 0);
    assert.equal(count(html, '<li class="entry">'), 1);
  });

  test('the breaking notes of an entry are shown under it (criterion 1)', () => {
    const html = page(record(older, 'feat!: drop the old flag\n\nBREAKING CHANGE: use --new <now>'), older);
    assert.ok(html.includes('<p class="note">use --new &lt;now&gt;</p>'), html);
  });

  test('text from a commit is escaped and adds no element (criterion 3)', () => {
    const plain = page(record(older, 'feat: plain'), older);
    const html = page(record(older, `feat(a&b): <script>alert(1)</script> "q" 'r' & <img src=x onerror=1>`), older);
    assert.ok(html.includes('<span class="scope">a&amp;b</span> &lt;script&gt;alert(1)&lt;/script&gt; &quot;q&quot; &#39;r&#39; &amp; &lt;img src=x onerror=1&gt;'), html);
    for (const tag of ['<script', '<img', '<a ', '<li', '<span', '<p']) {
      assert.equal(count(html, tag) - count(plain, tag), tag === '<span' ? 1 : 0, tag);
    }
  });

  test('control characters and direction marks are shown as visible text (criterion 3)', () => {
    const codes = [0x00, 0x1b, 0x7f, 0x85, 0x061c, 0x200e, 0x200f, 0x202a, 0x202e, 0x2028, 0x2029, 0x2066, 0x2069];
    const html = page(record(older, `feat: a${codes.map(ch).join('')}b`), older);
    const visible = codes.map(code => `${ch(0x5c)}u${code.toString(16).padStart(4, '0')}`).join('');
    assert.ok(html.includes(` a${visible}b`), html);
    for (const code of codes) assert.equal(html.includes(ch(code)), false, code.toString(16));
  });

  // Qodo local review finding 6cceaf42: a zero width space went into the page unchanged. The
  // page shows what the source hygiene check calls invisible, the ordinary space left out.
  test('every other invisible character is shown too, above U+FFFF in braces (criterion 3)', () => {
    // Zero width space and joiner, soft hyphen, no-break space, ideographic space, byte order
    // mark, word joiner, a variation selector, a language tag. The last two are in no such
    // class and are on the source hygiene list by name: the blank braille pattern, which looks
    // like a space, and the replacement character (PR 49 review finding 76a5f9ca).
    const codes = [0x200b, 0x200d, 0x00ad, 0x00a0, 0x3000, 0xfeff, 0x2060, 0xfe0f, 0xe0001, 0x2800, 0xfffd];
    const html = page(record(older, `feat: a b${codes.map(ch).join('')}c`), older);
    const visible = codes
      .map(code => (code > 0xffff ? `${ch(0x5c)}u{${code.toString(16)}}` : `${ch(0x5c)}u${code.toString(16).padStart(4, '0')}`))
      .join('');
    assert.ok(html.includes(`>a b${visible}c <`), html);
    for (const code of codes) assert.equal(html.includes(ch(code)), false, code.toString(16));
  });

  test('letters outside ASCII and emoji stay as they are (criterion 3)', () => {
    const subject = `caf${ch(0xe9)} ${ch(0x65e5)}${ch(0x672c)} ${ch(0x1f680)}`;
    assert.ok(page(record(older, `feat: ${subject}`), older).includes(`>${subject} <`));
  });

  // Qodo local review finding 0ab101b1: a wrapped BREAKING CHANGE footer has line breaks; they
  // are line breaks on the page, not escape codes.
  test('a breaking note of several lines keeps its lines (criterion 1)', () => {
    const html = page(record(older, 'feat!: drop the old flag\n\nBREAKING CHANGE: use --new\n  it takes <one> value\n  and no more'), older);
    assert.ok(html.includes('<p class="note">use --new<br>  it takes &lt;one&gt; value<br>  and no more</p>'), html);
    assert.equal(html.includes(`${ch(0x5c)}u000a`), false);
  });

  test('the page runs no script and loads nothing; its policy names the hash of its style (criterion 4)', () => {
    const html = page(stream, head);
    for (const part of ['<script', '<link', '<img', '<iframe', '<object', '<form', '@import', 'url(', ' style=', ' on']) {
      if (part === ' on') assert.equal(/<[^>]* on[a-z]+=/.test(html), false, 'an event handler attribute');
      else assert.equal(html.includes(part), false, part);
    }
    assert.equal(count(html, '<style>'), 1);
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
    const hash = createHash('sha256').update(style, 'utf8').digest('base64');
    assert.ok(
      html.includes(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'">`),
      'the policy',
    );
    assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<style>'), 'the policy comes before the style');
  });

  test('every link goes to one of the three files or below the repository URL (criterion 3)', () => {
    const html = page(stream + record('c'.repeat(40), 'docs: "><a href="https://evil.example/">x</a> (#9)'), head);
    const targets = [...html.matchAll(/href="([^"]*)"/g)].map(m => m[1]!);
    assert.notEqual(targets.length, 0);
    for (const target of targets) {
      assert.ok(['notes.json', 'notes.md', 'build.json'].includes(target) || target === repoUrl || target.startsWith(`${repoUrl}/`), target);
    }
    // The subject's own text is there once, escaped, and is not a link.
    assert.equal(count(html, 'href=&quot;https://evil.example/&quot;'), 1);
    assert.equal(count(html, '<a '), targets.length, 'every link element has one double-quoted target');
  });

  test('the same input gives the same page, and the other three files do not depend on it (criterion 6)', () => {
    assert.equal(page(stream, head), page(stream, head));
    assert.equal(/\b20[0-9]{2}-[0-9]{2}-[0-9]{2}/.test(page(stream, head)), false, 'no date on the page');
  });
});

// tickets/T-044-page-at-a-glance.md
// The page explains the product at a glance: tiles, coloured main sections, the minor sections
// folded, a strip on how the page is made. Still no script.
describe('index.html at a glance (T-044)', () => {
  const page = (s: string, commit: string) => buildSite({ stream: s, commit, repoUrl }).get('index.html')!;
  const count = (text: string, part: string) => text.split(part).length - 1;
  const shas = ['a', 'b', 'c', 'd', 'e', 'f'].map(ch => ch.repeat(40));
  const mixed =
    record(shas[0]!, 'feat!: drop the old flag\n\nBREAKING CHANGE: use --new') +
    record(shas[1]!, 'feat(render): add a thing') +
    record(shas[2]!, 'fix: mend a thing') +
    record(shas[3]!, 'docs: words') +
    record(shas[4]!, 'docs: more words') +
    record(shas[5]!, "Merge branch 'side'");

  test('tiles show the numbers of the document (criterion 1)', () => {
    const html = page(mixed, shas[0]!);
    const notes = JSON.parse(buildSite({ stream: mixed, commit: shas[0]!, repoUrl }).get('notes.json')!);
    assert.deepEqual(notes.counts, { shown: 5, total: 6, ignored: 1, malformed: 0 }, 'the breaking feature is shown once, under Breaking changes; the merge is ignored');
    assert.ok(html.includes(
      '<ul class="tiles">\n' +
      `<li><b>${notes.counts.total}</b> commits read</li>\n` +
      `<li><b>${notes.counts.shown}</b> entries shown</li>\n` +
      `<li><b>${notes.counts.ignored}</b> commits ignored</li>\n` +
      `<li><b>${notes.sections.length}</b> sections</li>\n` +
      '</ul>',
    ), html);
    assert.ok(html.includes(`Built from commit <a href="${repoUrl}/commit/${shas[0]}"><code>aaaaaaa</code></a>`));
  });

  // Qodo local review finding e6e00a62: the page said "merge commits" are the ignored ones, but
  // the product tells a merge by its message, so the page says exactly that.
  test('the page says which commits are ignored as the product decides it (criterion 1)', () => {
    const html = page(mixed, shas[0]!);
    assert.ok(html.includes('Ignored: commits whose message starts with &quot;Merge &quot;. Every other commit is an entry below.'), html);
    assert.equal(html.includes('Merge commits are the ignored ones'), false);
  });

  test('the three main sections are open and have their own accent; every section shows its count (criterion 2)', () => {
    const html = page(mixed, shas[0]!);
    assert.ok(html.includes('<section class="breaking">\n<div class="head"><h2>Breaking changes</h2><span class="count">1</span></div>'), html);
    assert.ok(html.includes('<section class="features">\n<div class="head"><h2>Features</h2><span class="count">1</span></div>'));
    assert.ok(html.includes('<section class="fixes">\n<div class="head"><h2>Bug fixes</h2><span class="count">1</span></div>'));
  });

  test('every other section is folded, closed, with its title and count in the summary (criterion 2)', () => {
    const html = page(mixed, shas[0]!);
    assert.ok(html.includes('<details class="minor">\n<summary><h2>docs</h2><span class="count">2</span></summary>'), html);
    assert.equal(count(html, '<details'), 1);
    assert.equal(html.includes('<details open'), false);
    assert.equal(count(html, '<section'), 3);
    // Folded is not left out: every entry is in the page.
    assert.equal(count(html, '<li class="entry">'), 5);
    assert.ok(html.includes('more words'));
  });

  test('a section title from a commit type is text, never a class (criteria 2, 5)', () => {
    const html = page(record(shas[0]!, 'features"onclick="x: odd type') + record(shas[1]!, 'Bug: capital type'), shas[0]!);
    const classes = [...html.matchAll(/ class="([^"]*)"/g)].map(m => m[1]!);
    const fixed = ['lead', 'tiles', 'built', 'files', 'release', 'breaking', 'features', 'fixes', 'minor', 'head', 'count', 'entry', 'scope', 'sha', 'pr', 'note', 'steps', 'made'];
    for (const name of classes) assert.ok(fixed.includes(name), name);
    assert.equal(/<[^>]* on[a-z]+=/.test(html), false);
  });

  test('a strip says how the page is made and where else the factory runs its product (criterion 3)', () => {
    const html = page(mixed, shas[0]!);
    // Not a heading of its own level: the h2 elements of the page are the sections of the notes.
    assert.ok(html.includes('<p class="made">How this page is made</p>'));
    const steps = /<ol class="steps">\n([\s\S]*?)<\/ol>/.exec(html);
    assert.ok(steps, 'the steps');
    assert.equal(count(steps[1]!, '<li>'), 3);
    assert.match(steps[1]!, /git history[\s\S]*tracenotes[\s\S]*This page/);
    assert.match(html, /commits of every pull request are checked by tracenotes/);
    assert.match(html, /version tag becomes a release only when it is the version tracenotes computes/);
  });

  test('it links the releases of the repository (criterion 4)', () => {
    assert.ok(page(mixed, shas[0]!).includes(`<a href="${repoUrl}/releases">releases</a>`));
  });

  test('the fixed headings of the page are not counted as sections (criterion 5)', () => {
    const html = page(mixed, shas[0]!);
    const notes = JSON.parse(buildSite({ stream: mixed, commit: shas[0]!, repoUrl }).get('notes.json')!);
    const sectionTitles = [...html.matchAll(/<(?:div class="head"|summary)><h2>([^<]*)<\/h2>/g)].map(m => m[1]);
    assert.deepEqual(sectionTitles, notes.sections.map((s: { title: string }) => s.title));
  });
});

// tickets/T-046-loose-ends.md
// The page names the latest release when the build is told one. Nothing else changes.
describe('the latest release on the page (T-046)', () => {
  const plain = buildSite({ stream, commit: head, repoUrl });
  const args = (dir: string, ...more: string[]) => ['--commit', head, '--repo-url', repoUrl, '--out', dir, ...more];

  test('with a release the page has one line naming it, linked to its release (criterion 1)', () => {
    const files = buildSite({ stream, commit: head, repoUrl, release: 'v0.1.0' });
    const html = files.get('index.html')!;
    assert.ok(html.includes(
      `<p class="latest">Latest release when this page was built: <a href="${repoUrl}/releases/tag/v0.1.0">v0.1.0</a>. tracenotes decided its number and wrote its notes.</p>`,
    ), html);
    assert.equal(html.split('class="latest"').length - 1, 1);
  });

  test('the policy still names the hash of the one style, which now has the rule for that line (criterion 1)', () => {
    const html = buildSite({ stream, commit: head, repoUrl, release: 'v0.1.0' }).get('index.html')!;
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
    assert.ok(style.includes('.latest {'));
    const hash = createHash('sha256').update(style, 'utf8').digest('base64');
    assert.ok(html.includes(`style-src 'sha256-${hash}'`));
    assert.equal(plain.get('index.html')!.includes('.latest {'), false);
  });

  // Seen at 375 pixels (evidence/day21/t046/04-page-375-before.png): the links had nothing between
  // them, so the row could not wrap and "repository" ran off the screen.
  test('the file links can wrap: there is a space between them (criterion 4)', () => {
    const html = plain.get('index.html')!;
    const row = /<p class="files">(.*)<\/p>/.exec(html)![1]!;
    assert.equal(row.split('</a> <a ').length, 5);
    assert.equal(row.includes('</a><a '), false);
  });

  test('the other three files never change with the release (criterion 1)', () => {
    const files = buildSite({ stream, commit: head, repoUrl, release: 'v12.0.3' });
    for (const name of ['notes.json', 'notes.md', 'build.json']) assert.equal(files.get(name), plain.get(name), name);
  });

  test('without a release the page has no line for one and no style rule for it (criterion 1)', () => {
    const html = plain.get('index.html')!;
    assert.equal(html.includes('class="latest"'), false);
    assert.equal(html.includes('Latest release'), false);
    assert.equal(html.includes('.latest'), false);
    assert.equal(buildSite({ stream, commit: head, repoUrl, release: undefined }).get('index.html'), html);
  });

  test('a release that is not v<major>.<minor>.<patch> is refused (criterion 1)', () => {
    for (const bad of ['', '0.1.0', 'v1', 'v1.2', 'v01.2.3', 'v1.2.3-rc.1', 'v1.2.3 ', 'V1.2.3', 'v1.2.3"><script>', 'v1.2.3/../x', 'v1.2.3\n']) {
      assert.throws(
        () => buildSite({ stream, commit: head, repoUrl, release: bad }),
        (error: unknown) => error instanceof RangeError && /^invalid release .*: expected v<major>\.<minor>\.<patch>$/.test(error.message) && !error.message.includes('\n'),
        JSON.stringify(bad),
      );
    }
  });

  test('as a child process: --release reaches the page; a bad one exits 1 and writes nothing (criterion 1)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'site');
      const good = run(script, args(out, '--release', 'v0.1.0'), stream);
      assert.equal(good.stderr, '');
      assert.equal(good.status, 0);
      assert.ok(readFileSync(path.join(out, 'index.html'), 'utf8').includes('releases/tag/v0.1.0">v0.1.0</a>'));
      const refused = path.join(dir, 'refused');
      const bad = run(script, args(refused, '--release', 'latest'), stream);
      assert.equal(bad.status, 1);
      assert.equal(bad.stderr, 'error: invalid release "latest": expected v<major>.<minor>.<patch>\n');
      assert.equal(existsSync(refused), false);
      const twice = run(script, args(refused, '--release', 'v0.1.0', '--release', 'v0.2.0'), stream);
      assert.equal(twice.status, 2);
      assert.match(twice.stderr, /^error: --release given twice\n/);
      assert.equal(existsSync(refused), false);
    });
  });
});

describe('pages.yml asks which tag is released before it builds (T-046)', () => {
  const workflow = readFileSync(path.join(repoRoot, '.github', 'workflows', 'pages.yml'), 'utf8').replace(/\r\n/g, '\n');
  const stepStarts = [...workflow.matchAll(/^      - /gm)].map(match => match.index);
  const steps = stepStarts.map((start, index) => workflow.slice(start, stepStarts[index + 1] ?? workflow.length));
  const build = steps.find(step => step.includes('scripts/build-site.ts'));

  test('the workflow still only reads the repository (criterion 2)', () => {
    assert.match(workflow, /^permissions:\n  contents: read\n/m);
    assert.equal((workflow.match(/contents: write/g) ?? []).length, 0);
  });

  test('one step holds a token, it is the first, and it runs nothing from the repository (criterion 2)', () => {
    const withToken = steps.filter(step => /github\.token|secrets\./.test(step));
    assert.equal(withToken.length, 1);
    assert.equal(withToken[0], steps[0]);
    assert.ok(steps[1]!.includes('actions/checkout@'), 'the checkout comes after it');
    assert.equal(/\bnode\b|npm|scripts\//.test(withToken[0]!), false);
    assert.ok(withToken[0]!.includes(`gh api "repos/$REPO/releases" --paginate --jq '.[] | select(.draft | not) | .tag_name' > "$RUNNER_TEMP/released"`));
  });

  // Qodo local review finding cc712630: a nearer version tag without a release (refused, or its
  // release still being made) must not hide an older release. The search is the one of
  // release.yml: every merged version tag, kept only if plain and released, the nearest on the
  // commit's own line wins.
  test('the build passes --release only for the nearest released version tag on the commit\'s own line (criterion 2)', () => {
    assert.ok(build, 'the build step');
    assert.ok(build.includes('git rev-list --first-parent "$COMMIT" > "$RUNNER_TEMP/first-parent"'));
    assert.ok(build.includes(`done < <(git tag --merged "$COMMIT" --list 'v*')`));
    assert.ok(build.includes('if ! grep -qxF -- "$candidate" "$RUNNER_TEMP/released"; then continue; fi'));
    assert.ok(build.includes(`line="$(grep -nxF -- "$at" "$RUNNER_TEMP/first-parent" | cut -d: -f1 || true)"`));
    assert.equal(build.includes('git describe'), false);
    // Qodo local review finding e15d893f: a tag the builder would refuse (v1.2.3-rc.1) must leave
    // the page without the line, not stop the deployment.
    assert.ok(build.includes(String.raw`if ! [[ "$candidate" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then continue; fi`));
    assert.ok(build.includes('if [ -n "$tag" ]; then'));
    assert.ok(build.includes(`release=(--release "$tag")`));
    assert.ok(build.includes('--out _site "${release[@]}"'));
    assert.equal(/github\.token|GH_TOKEN/.test(build), false);
  });
});

describe('build-site command', () => {
  const args = (dir: string) => ['--commit', head, '--repo-url', repoUrl, '--out', dir];

  test('writes the four files into a new directory (criteria 1, 5)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'site');
      const result = run(script, args(out), stream);
      assert.equal(result.stderr, '');
      assert.equal(result.status, 0);
      assert.deepEqual(readdirSync(out).sort(), [...SITE_FILES].sort());
      const files = buildSite({ stream, commit: head, repoUrl });
      for (const name of SITE_FILES) assert.equal(readFileSync(path.join(out, name), 'utf8'), files.get(name), name);
    });
  });

  test('a refusal prints one line, exits 1 and writes nothing (criterion 2)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'site');
      const result = run(script, args(out), stream + 'not a record\u001e\n');
      assert.equal(result.status, 1);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /^error: .*1 malformed record.*\n$/);
      assert.equal(existsSync(out), false);
    });
  });

  // Qodo local review finding 723eb8cd: mkdtemp makes its directory for the owner only, and
  // GitHub Pages refuses an artifact whose directory others cannot read. Windows has no such
  // mode bits, so there the test has nothing to check.
  test('the directory and its files are readable by everyone (criterion 5)', { skip: process.platform === 'win32' }, () => {
    inTempDir(dir => {
      const out = path.join(dir, 'site');
      const result = run(script, args(out), stream);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(statSync(out).mode & 0o777, 0o755);
      for (const name of SITE_FILES) {
        assert.equal(statSync(path.join(out, name)).mode & 0o777, 0o644, name);
      }
    });
  });

  // Qodo PR 44 review finding da4c1646: the modes must not depend on the umask of the caller.
  test('the modes are the same under a restrictive umask (criterion 5)', { skip: process.platform === 'win32' }, () => {
    inTempDir(dir => {
      const out = path.join(dir, 'site');
      const command = 'umask 077 && exec "$0" "$@"';
      const result = spawnSync('sh', ['-c', command, process.execPath, script, ...args(out)], { input: stream, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(statSync(out).mode & 0o777, 0o755);
      for (const name of SITE_FILES) {
        assert.equal(statSync(path.join(out, name)).mode & 0o777, 0o644, name);
      }
    });
  });

  // Qodo PR 44 review finding 7ab639c8: a link that points nowhere "does not exist" for a check
  // that follows links, and a rename would then have replaced it.
  test('refuses an output path that is a link to nothing (criterion 5)', { skip: process.platform === 'win32' }, () => {
    inTempDir(dir => {
      const out = path.join(dir, 'site');
      symlinkSync(path.join(dir, 'nowhere'), out);
      const result = run(script, args(out), stream);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /^error: output directory .* already exists\n$/);
      assert.equal(lstatSync(out).isSymbolicLink(), true);
      assert.deepEqual(readdirSync(dir), ['site']);
    });
  });

  // The build never writes into a directory it did not make, so it has nothing of anyone else's
  // to clean up (Qodo local review findings afdf2ca4 and 51e2696c).
  test('refuses an output directory that exists, empty or not (criterion 5)', () => {
    inTempDir(dir => {
      const empty = path.join(dir, 'empty');
      mkdirSync(empty);
      writeFileSync(path.join(dir, 'keep.txt'), 'mine');
      for (const out of [dir, empty, path.join(dir, 'keep.txt')]) {
        const result = run(script, args(out), stream);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /^error: output directory .* already exists\n$/);
      }
      assert.deepEqual(readdirSync(dir).sort(), ['empty', 'keep.txt']);
      assert.deepEqual(readdirSync(empty), []);
    });
  });

  test('does not create missing parent directories (criterion 5)', () => {
    inTempDir(dir => {
      const result = run(script, args(path.join(dir, 'a', 'b', 'site')), stream);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /^error: cannot write to .*\n$/);
      assert.deepEqual(readdirSync(dir), []);
    });
  });

  // Qodo local review finding c03742ea: a write that fails part-way must not leave half a site.
  test('a write that fails part-way leaves nothing behind (criterion 5)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'new');
      let calls = 0;
      const result = main(args(out), Buffer.from(stream), (file, text) => {
        if (++calls === 3) throw new Error('disk full');
        writeFileSync(file, text);
      });
      assert.equal(result.code, 1);
      assert.match(result.stderr, /^error: cannot write to .*disk full\n$/);
      assert.equal(calls, 3);
      assert.deepEqual(readdirSync(dir), []);
    });
  });

  test('a stream with a leading byte order mark builds like the parser reads it (criterion 1)', () => {
    const files = buildSite({ stream: `\ufeff${stream}`, commit: head, repoUrl });
    assert.deepEqual(files, buildSite({ stream, commit: head, repoUrl }));
  });

  test('input that is not valid UTF-8 is refused, not repaired (criterion 2, rule 6)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'site');
      const bytes = Buffer.concat([Buffer.from(record(head, 'feat: a thing')), Buffer.from([0xff, 0x1e])]);
      const result = spawnSync(process.execPath, [script, ...args(out)], { input: bytes, encoding: 'utf8' });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /^error: .*not valid UTF-8.*\n$/);
      assert.equal(existsSync(out), false);
    });
  });

  test('usage errors exit 2 and keep the value on one line (criteria 2, 5)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'site');
      const cases: string[][] = [
        [],
        ['--commit', head, '--repo-url', repoUrl],
        ['--commit', head, '--repo-url', repoUrl, '--out'],
        ['--commit', head, '--commit', head, '--repo-url', repoUrl, '--out', out],
        ['--commit', head, '--repo-url', repoUrl, '--out', out, '--force'],
        ['--commit', `${head}\nerror: forged`, '--repo-url', repoUrl, '--out', out],
      ];
      for (const argv of cases) {
        const result = run(script, argv, stream);
        assert.equal(result.status, 2, JSON.stringify(argv));
        assert.equal(result.stdout, '');
        assert.equal(result.stderr.split('\n').filter(line => line.startsWith('error:')).length, 1, result.stderr);
        assert.equal(existsSync(out), false);
      }
    });
  });
});
