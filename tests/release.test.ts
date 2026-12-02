import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { main, releaseNotes } from '../scripts/release.ts';
import { groupGitLog, parseGitLog, renderMarkdown } from '../src/index.ts';

// tickets/T-025-release-on-tag.md
// A version tag becomes a GitHub Release only when it is the version tracenotes computes from
// the commits since the previous tag; the notes of the release are what tracenotes renders.
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(repoRoot, 'scripts', 'release.ts');
const workflow = readFileSync(path.join(repoRoot, '.github', 'workflows', 'release.yml'), 'utf8').split(/\r?\n/);
const repoUrl = 'https://github.com/example/project';
const head = 'a'.repeat(40);
const older = 'b'.repeat(40);
const FS = String.fromCodePoint(0x1f);
const RS = String.fromCodePoint(0x1e);

const record = (sha: string, message: string) => `${sha}${FS}Ada${FS}2026-11-27T10:00:00+00:00${FS}${message}${RS}\n`;
const stream = record(head, 'feat(render): add a thing (#7)') + record(older, 'fix: mend a thing');
const base = { stream, tag: 'v0.1.0', current: '0.0.0', commit: head, packageVersion: '0.1.0', repoUrl };
const args = (o: Partial<Record<'tag' | 'current' | 'commit' | 'packageVersion' | 'repoUrl' | 'out', string>>) => {
  const all = { tag: 'v0.1.0', current: '0.0.0', commit: head, packageVersion: '0.1.0', repoUrl, ...o };
  return [
    '--tag', all.tag, '--current', all.current, '--commit', all.commit,
    '--package-version', all.packageVersion, '--repo-url', all.repoUrl, ...(all.out === undefined ? [] : ['--out', all.out]),
  ];
};

function inTempDir(body: (dir: string) => void): void {
  const dir = mkdtempSync(path.join(tmpdir(), 'tracenotes-release-'));
  try {
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('releaseNotes', () => {
  test('the notes are the version line, what render prints without its heading, and a closing line (criterion 3)', () => {
    const notes = releaseNotes(base);
    const markdown = renderMarkdown(groupGitLog(parseGitLog(stream)), { repoUrl });
    assert.ok(markdown.startsWith('## Unreleased\n\n'));
    assert.equal(
      notes,
      'Version 0.1.0, after 0.0.0. Rule `feat`: A new feature (type feat) with no breaking change bumps the minor version.\n\n' +
      `Triggered by 1 commit: [${head.slice(0, 7)}](${repoUrl}/commit/${head}).\n\n` +
      markdown.slice('## Unreleased\n\n'.length) +
      `\nVersion and notes by [tracenotes](${repoUrl}), from the commits of this release.\n`,
    );
    assert.equal(releaseNotes(base), notes);
  });

  test('a fix after a release is a patch; several triggering commits are counted (criterion 3)', () => {
    const fixes = record(head, 'fix: one') + record(older, 'fix: two');
    const notes = releaseNotes({ ...base, stream: fixes, tag: 'v1.4.3', current: '1.4.2', packageVersion: '1.4.3' });
    assert.ok(notes.startsWith('Version 1.4.3, after 1.4.2. Rule `fix`: '), notes);
    // PR 51 review finding ecffb05e: a count alone does not explain a bump (project rule 3).
    assert.ok(notes.includes(`\n\nTriggered by 2 commits: [${head.slice(0, 7)}](${repoUrl}/commit/${head}), [${older.slice(0, 7)}](${repoUrl}/commit/${older}).\n\n`), notes);
  });

  test('refuses a tag that is not the version tracenotes computes, and names both (criterion 2)', () => {
    assert.throws(
      () => releaseNotes({ ...base, tag: 'v0.2.0', packageVersion: '0.2.0' }),
      { name: 'RangeError', message: 'tag v0.2.0 is not the version tracenotes computes from 0.0.0: 0.1.0 (rule feat)' },
    );
    assert.throws(
      () => releaseNotes({ ...base, tag: 'v1.0.0', packageVersion: '1.0.0' }),
      /^RangeError: tag v1\.0\.0 is not the version tracenotes computes from 0\.0\.0: 0\.1\.0 \(rule feat\)$/,
    );
  });

  test('refuses a range that makes no new version (criterion 2)', () => {
    assert.throws(
      () => releaseNotes({ ...base, stream: record(head, 'docs: words'), tag: 'v0.1.0', current: '0.1.0' }),
      { name: 'RangeError', message: 'the commits since 0.1.0 make no new version (rule none)' },
    );
  });

  test('refuses a package version that is not the tag (criterion 2)', () => {
    assert.throws(
      () => releaseNotes({ ...base, packageVersion: '0.0.9' }),
      { name: 'RangeError', message: 'package.json says version "0.0.9", the tag is v0.1.0' },
    );
  });

  test('refuses a tag that is not v and three numbers, as received (criterion 2, rule 6)', () => {
    for (const tag of ['0.1.0', 'v0.1', 'v0.1.0 ', ' v0.1.0', 'v01.1.0', 'v0.1.0-rc1', 'V0.1.0', 'v0.1.0\n', '']) {
      assert.throws(() => releaseNotes({ ...base, tag }), /^RangeError: invalid tag "[^\n]*": expected v<major>\.<minor>\.<patch>$/, JSON.stringify(tag));
    }
  });

  test('refuses a current version that version itself rejects (criterion 2)', () => {
    assert.throws(() => releaseNotes({ ...base, current: 'v0.0.0' }), /^RangeError: invalid version "v0\.0\.0"/);
  });

  test('refuses what the site build refuses: the same history checks (criterion 2)', () => {
    assert.throws(() => releaseNotes({ ...base, stream: '' }), /^RangeError: the history has no commit$/);
    assert.throws(() => releaseNotes({ ...base, stream: stream.trimEnd().slice(0, -1) }), /^RangeError: the history does not end with a record terminator$/);
    assert.throws(() => releaseNotes({ ...base, stream: stream + `junk${RS}\n` }), /^RangeError: the history has 1 malformed record; first: "missing fields"$/);
    assert.throws(() => releaseNotes({ ...base, stream: stream + `\n \n${RS}\n` }), /^RangeError: the history has 1 malformed record; first: "empty record"$/);
    assert.throws(() => releaseNotes({ ...base, commit: older }), new RegExp(`^RangeError: the history starts at ${head}, not at ${older}$`));
    assert.throws(() => releaseNotes({ ...base, commit: head.toUpperCase() }), /^RangeError: invalid commit "A{40}": expected 40 lower-case hex characters$/);
  });

  // PR 51 review finding 1b00b7e8: the product's message for a rejected URL quotes the URL, and a
  // URL can carry a token. The release command says what it expects and repeats nothing.
  test('a rejected repository URL is not repeated in the message (criterion 2)', () => {
    for (const url of ['http://github.com/example/project', 'https://user:s3cr3t-token@github.com/example/project', '']) {
      assert.throws(
        () => releaseNotes({ ...base, repoUrl: url }),
        { name: 'RangeError', message: 'invalid repository URL: expected https://<host>/<owner>/<repo>' },
        JSON.stringify(url),
      );
    }
    inTempDir(dir => {
      const result = run(args({ out: path.join(dir, 'notes.md'), repoUrl: 'https://user:s3cr3t-token@github.com/example/project' }), stream);
      assert.equal(result.status, 1);
      assert.equal(result.stderr, 'error: invalid repository URL: expected https://<host>/<owner>/<repo>\n');
      assert.equal((result.stdout + result.stderr).includes('s3cr3t'), false);
    });
  });
});

const run = (argv: string[], input: string) => spawnSync(process.execPath, [script, ...argv], { input, encoding: 'utf8' });

describe('release command', () => {
  // PR 51 review finding 9d83b38a: the boundary of the command (arguments, stdin, exit codes,
  // the direct-invocation check) is tested through a real child process, as the project rule
  // asks for the CLI. The cases live in this file, next to the script's other tests, as those
  // of scripts/build-site.ts live in tests/build-site.test.ts.
  test('as a child process: usage errors exit 2 with the usage text, and nothing is written (criterion 1)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'notes.md');
      const none = run([], '');
      assert.equal(none.status, 2);
      assert.equal(none.stdout, '');
      assert.match(none.stderr, /^error: --tag, --current, --commit, --package-version, --repo-url and --out are all required\n\nUsage: git log /);
      const unknown = run([...args({ out }), '--force', 'yes'], stream);
      assert.equal(unknown.status, 2);
      assert.match(unknown.stderr, /^error: unknown option "--force"\n/);
      const twice = run([...args({ out }), '--out', out], stream);
      assert.equal(twice.status, 2);
      assert.match(twice.stderr, /^error: --out given twice\n/);
      assert.equal(existsSync(out), false);
    });
  });

  test('as a child process: empty stdin is a refusal, exit 1 (criterion 1)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'notes.md');
      const result = run(args({ out }), '');
      assert.equal(result.status, 1);
      assert.equal(result.stderr, 'error: the history has no commit\n');
      assert.equal(existsSync(out), false);
    });
  });

  test('writes the notes to the file and prints nothing (criterion 1)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'notes.md');
      const result = run(args({ out }), stream);
      assert.equal(result.stderr, '');
      assert.equal(result.stdout, '');
      assert.equal(result.status, 0);
      assert.equal(readFileSync(out, 'utf8'), releaseNotes(base));
    });
  });

  test('a refusal prints one line, exits 1 and writes nothing (criterion 1)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'notes.md');
      const result = run(args({ out, tag: 'v0.2.0', packageVersion: '0.2.0' }), stream);
      assert.equal(result.status, 1);
      assert.equal(result.stderr, 'error: tag v0.2.0 is not the version tracenotes computes from 0.0.0: 0.1.0 (rule feat)\n');
      assert.equal(existsSync(out), false);
    });
  });

  test('does not write over a file that exists (criterion 1)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'notes.md');
      writeFileSync(out, 'mine');
      const result = run(args({ out }), stream);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /^error: cannot write to "[^\n]*": [^\n]*EEXIST[^\n]*\n$/);
      assert.equal(readFileSync(out, 'utf8'), 'mine');
    });
  });

  // Qodo local review finding 9b85b5c2: a file left half written would make a retry at the
  // same path fail with EEXIST.
  test('a write that fails part-way leaves no file behind (criterion 1)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'notes.md');
      const result = main(args({ out }), Buffer.from(stream), (fd, text) => {
        writeSync(fd, text.slice(0, 10));
        throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
      });
      assert.equal(result.code, 1);
      assert.match(result.stderr, /^error: cannot write to "[^\n]*": ENOSPC: no space left on device, write\n$/);
      assert.equal(existsSync(out), false);
    });
  });

  // Qodo local review finding 2c8928b6: exit 1 means nothing was written, also when the file
  // was written in full and could not be closed.
  test('a file that cannot be closed is removed too (criterion 1)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'notes.md');
      const result = main(args({ out }), Buffer.from(stream), (fd, text) => {
        writeSync(fd, text);
        closeSync(fd); // the command's own close then fails with EBADF
      });
      assert.equal(result.code, 1);
      assert.match(result.stderr, /^error: cannot write to "[^\n]*": [^\n]*EBADF[^\n]*\n$/);
      assert.equal(existsSync(out), false);
    });
  });

  // Qodo local review finding 29bcf32d: the clean-up may remove only what this run made. A
  // path this run could not take is never written to and never removed.
  test('a path that is taken is left alone: the writer is not called and nothing is removed (criterion 1)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'notes.md');
      writeFileSync(out, 'mine');
      let called = false;
      const result = main(args({ out }), Buffer.from(stream), () => {
        called = true;
        throw new Error('must not be called');
      });
      assert.equal(result.code, 1);
      assert.match(result.stderr, /EEXIST/);
      assert.equal(called, false);
      assert.equal(readFileSync(out, 'utf8'), 'mine');

      const missingParent = main(args({ out: path.join(dir, 'no-such-dir', 'notes.md') }), Buffer.from(stream));
      assert.equal(missingParent.code, 1);
      assert.match(missingParent.stderr, /^error: cannot write to "[^\n]*": [^\n]*ENOENT[^\n]*\n$/);
      assert.equal(existsSync(path.join(dir, 'no-such-dir')), false);
    });
  });

  test('input that is not valid UTF-8 is refused, not repaired (criterion 2, rule 6)', () => {
    inTempDir(dir => {
      const out = path.join(dir, 'notes.md');
      const result = main(args({ out }), new Uint8Array([...Buffer.from(stream), 0xff]));
      assert.deepEqual(result, { code: 1, stderr: 'error: the history on stdin is not valid UTF-8\n' });
      assert.equal(existsSync(out), false);
    });
  });

  test('usage errors exit 2 and keep the value on one line (criterion 1)', () => {
    const usage = (argv: string[], first: string) => {
      const result = main(argv, new Uint8Array());
      assert.equal(result.code, 2, argv.join(' '));
      assert.equal(result.stderr.split('\n')[0], first);
      assert.match(result.stderr, /\n\nUsage: git log --format=<log format> <range> \| node scripts\/release\.ts /);
    };
    usage([], 'error: --tag, --current, --commit, --package-version, --repo-url and --out are all required');
    usage(args({}), 'error: --tag, --current, --commit, --package-version, --repo-url and --out are all required');
    usage([...args({ out: 'x' }), '--tag', 'v0.1.0'], 'error: --tag given twice');
    usage([...args({}), '--out'], 'error: --out needs a value');
    usage(['--nope\nsecond', 'x'], 'error: unknown option "--nope\\nsecond"');
  });
});

/** The lines of one job: from its key line to the line before the next job or the end. */
function jobLines(name: string): string[] {
  const start = workflow.indexOf(`  ${name}:`);
  if (start === -1) return [];
  const rest = workflow.slice(start + 1);
  const next = rest.findIndex(line => /^ {0,2}\S/.test(line) && !/^ {2}#/.test(line));
  return [workflow[start]!, ...(next === -1 ? rest : rest.slice(0, next))];
}

/** The lines of the `run: |` script of the step with this name, without their indentation. */
function runScript(job: string[], stepName: string): string[] {
  const at = job.indexOf(`      - name: ${stepName}`);
  if (at === -1) return [];
  const rest = job.slice(at + 1);
  const start = rest.findIndex(line => /^ {8}run: \|[ \t]*$/.test(line));
  if (start === -1) return [];
  const body = rest.slice(start + 1);
  const end = body.findIndex(line => line !== '' && !line.startsWith('          '));
  return (end === -1 ? body : body.slice(0, end)).map(line => line.slice(10));
}

const notesJob = jobLines('notes');
const releaseJob = jobLines('release');
const NOTES_STEP = 'tracenotes decides the version and writes the notes';
const RELEASED_STEP = 'Which version tags have a release';
const releasedScript = runScript(notesJob, RELEASED_STEP);
const RELEASE_STEP = 'Create the release';
const notesScript = runScript(notesJob, NOTES_STEP);
const releaseScript = runScript(releaseJob, RELEASE_STEP);

describe('release.yml', () => {
  test('it runs on a pushed version tag and on nothing else (criterion 4)', () => {
    const at = workflow.indexOf('on:');
    assert.deepEqual(workflow.slice(at, at + 4), ['on:', '  push:', "    tags: ['v*.*.*']", '']);
  });

  test('the workflow and the notes job can only read; only the release job can write (criterion 4)', () => {
    const at = workflow.indexOf('permissions:');
    assert.deepEqual(workflow.slice(at, at + 3), ['permissions:', '  contents: read', '']);
    assert.equal(notesJob.some(line => line.includes('permissions:')), false);
    const p = releaseJob.indexOf('    permissions:');
    assert.notEqual(p, -1);
    assert.deepEqual(releaseJob.slice(p, p + 2), ['    permissions:', '      contents: write']);
    assert.equal(workflow.filter(line => /^\s*[a-z-]+: write\s*$/.test(line)).length, 1);
  });

  test('the release job checks nothing out and runs no code of the repository (criterion 4)', () => {
    assert.notEqual(releaseJob.length, 0);
    assert.equal(releaseJob.some(line => /^\s*-? *uses:/.test(line)), false, 'the release job runs no action');
    assert.ok(releaseJob.includes('    needs: notes'));
    for (const line of releaseScript) assert.equal(/\b(node|npm|npx|git|bash|sh)\b|\.\//.test(line), false, line);
    assert.ok(releaseScript.includes('gh release create "$TAG" --repo "$REPO" --verify-tag --title "$TAG" --notes-file "$RUNNER_TEMP/release-notes.md"'));
  });

  // Qodo local review finding be593d49: a tag moved between the two jobs would get notes made
  // for another commit.
  test('the release job makes the release only if the tag still points at the checked commit (criterion 4)', () => {
    // "commits/tags/<name>" answers 422 for an annotated tag; the full ref name works for both
    // kinds (evidence/day21/t025/06-tag-api.txt).
    const check = releaseScript.indexOf('now="$(gh api "repos/$REPO/commits/refs/tags/$TAG" --jq .sha)"');
    const create = releaseScript.findIndex(line => line.startsWith('gh release create '));
    assert.notEqual(check, -1, releaseScript.join('\n'));
    assert.ok(check < create, 'the check comes before the release');
    assert.deepEqual(releaseScript.slice(check + 1, check + 5), [
      'if [ "$now" != "$COMMIT" ]; then',
      '  echo "error: tag $TAG points at $now now, the notes were made for $COMMIT" >&2',
      '  exit 1',
      'fi',
    ]);
    assert.ok(notesJob.includes('      commit: ${{ steps.notes.outputs.commit }}'));
  });

  test('no expression is written into a script; values come through env (criterion 4)', () => {
    assert.notEqual(notesScript.length, 0);
    assert.notEqual(releaseScript.length, 0);
    for (const line of [...notesScript, ...releaseScript]) assert.equal(line.includes('${{'), false, line);
    assert.ok(notesJob.includes('          TAG: ${{ github.ref_name }}'));
    assert.ok(releaseJob.includes('          GH_TOKEN: ${{ github.token }}'));
    assert.ok(releaseJob.includes('          NOTES_B64: ${{ needs.notes.outputs.notes }}'));
    assert.ok(releaseJob.includes('          COMMIT: ${{ needs.notes.outputs.commit }}'));
    assert.equal(notesJob.some(line => line.includes('secrets.')), false);
  });

  // Qodo local review finding d78dd321: a version tag the workflow refused has no release and
  // must not become the "previous release" of the next one.
  test('the notes job asks GitHub which tags are releases, before anything is checked out (criterion 4)', () => {
    const steps = notesJob.filter(line => /^ {6}- /.test(line));
    assert.equal(steps[0], `      - name: ${RELEASED_STEP}`);
    assert.deepEqual(releasedScript.filter(line => line !== ''), [
      `gh api "repos/$REPO/releases" --paginate --jq '.[] | select(.draft | not) | .tag_name' > "$RUNNER_TEMP/released"`,
    ]);
    // The read-only token is in that one step and in no step that runs code of the repository.
    const tokenLines = notesJob.map((line, i) => (line.includes('github.token') ? i : -1)).filter(i => i !== -1);
    assert.equal(tokenLines.length, 1);
    const first = notesJob.indexOf(`      - name: ${RELEASED_STEP}`);
    const second = notesJob.findIndex((line, i) => i > first && /^ {6}- /.test(line));
    assert.ok(tokenLines[0]! > first && tokenLines[0]! < second, 'the token belongs to the first step');
  });

  test('the notes job fetches the whole history, keeps no credential and uses bash with pipefail (criterion 4)', () => {
    const at = notesJob.findIndex(line => /^ {6}- uses: actions\/checkout@/.test(line));
    assert.notEqual(at, -1);
    assert.deepEqual(notesJob.slice(at + 1, at + 4), ['        with:', '          fetch-depth: 0', '          persist-credentials: false']);
    const step = notesJob.indexOf(`      - name: ${NOTES_STEP}`);
    assert.ok(notesJob.slice(step, step + 4).includes('        shell: bash'));
  });
});

// The script is bash and runs on Linux. On Windows `bash` may be Git Bash, WSL or nothing, so
// these tests run where the job runs (as tests/commit-gate.test.ts does).
describe('the notes job script on a real repository', { skip: process.platform === 'win32' }, () => {
  const withoutGit = (): NodeJS.ProcessEnv =>
    Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_')));

  function git(dir: string, ...argv: string[]): string {
    const identity = ['-c', 'user.name=Ada', '-c', 'user.email=ada@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false'];
    const result = spawnSync('git', [...identity, ...argv], { cwd: dir, encoding: 'utf8', env: withoutGit() });
    assert.equal(result.status, 0, `git ${argv.join(' ')}: ${result.stderr}`);
    return result.stdout.trim();
  }

  function commit(dir: string, file: string, message: string): void {
    writeFileSync(path.join(dir, file), `${message}\n`);
    git(dir, 'add', file);
    git(dir, 'commit', '-q', '-m', message);
  }

  /** A clone as the workflow has it: `origin/main` exists, HEAD is detached at the tag. */
  function repository(build: (origin: string) => void, tag: string): { dir: string; clone: string } {
    const dir = mkdtempSync(path.join(tmpdir(), 'tracenotes-release-repo-'));
    const origin = path.join(dir, 'origin');
    const clone = path.join(dir, 'clone');
    git(dir, 'init', '-q', '-b', 'main', origin);
    writeFileSync(path.join(origin, 'package.json'), '{ "version": "0.1.0" }\n');
    git(origin, 'add', 'package.json');
    git(origin, 'commit', '-q', '-m', 'chore: base');
    build(origin);
    git(dir, 'clone', '-q', origin, clone);
    git(clone, 'switch', '-q', '--detach', tag);
    return { dir, clone };
  }

  function runNotes(clone: string, tag: string, released: string[] = []) {
    const text = notesScript.join('\n').replace('node scripts/release.ts', `node ${JSON.stringify(script)}`);
    const output = path.join(clone, '..', 'github-output');
    writeFileSync(output, '');
    writeFileSync(path.join(clone, '..', 'released'), released.map(name => `${name}\n`).join(''));
    const env = { ...withoutGit(), TAG: tag, REPO_URL: repoUrl, RUNNER_TEMP: path.join(clone, '..'), GITHUB_OUTPUT: output };
    const result = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', text], { cwd: clone, encoding: 'utf8', env });
    const written = readFileSync(output, 'utf8');
    const value = (name: string) => written.split('\n').find(line => line.startsWith(`${name}=`))?.slice(name.length + 1) ?? '';
    const notes = Buffer.from(value('notes'), 'base64').toString('utf8');
    return { ...result, notes, commit: value('commit'), output: written };
  }

  function inRepository(build: (origin: string) => void, tag: string, body: (clone: string) => void): void {
    const { dir, clone } = repository(build, tag);
    try {
      body(clone);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  test('the first tag: the whole history from 0.0.0 (criterion 4)', () => {
    inRepository(origin => {
      commit(origin, 'a.txt', 'feat: one');
      git(origin, 'tag', 'v0.1.0');
    }, 'v0.1.0', clone => {
      const result = runNotes(clone, 'v0.1.0');
      assert.equal(result.status, 0, result.stderr);
      assert.ok(result.notes.startsWith('Version 0.1.0, after 0.0.0. Rule `feat`: '), result.output);
      assert.ok(result.notes.includes('_2 of 2 commits shown; '), result.notes);
      assert.ok(result.notes.includes(`\n\nTriggered by 1 commit: [`), result.notes);
      assert.equal(result.commit, git(clone, 'rev-parse', 'HEAD'));
      assert.deepEqual(result.output.split('\n').map(line => line.split('=')[0]), ['commit', 'notes', ''], 'one line per output');
    });
  });

  test('a later tag: only the commits since the previous version tag (criterion 4)', () => {
    inRepository(origin => {
      commit(origin, 'a.txt', 'feat: one');
      git(origin, 'tag', 'v0.1.0');
      git(origin, 'tag', 'not-a-version');
      git(origin, 'tag', 'v0.1.0-rc1');
      commit(origin, 'b.txt', 'fix: two');
      writeFileSync(path.join(origin, 'package.json'), '{ "version": "0.1.1" }\n');
      git(origin, 'add', 'package.json');
      git(origin, 'commit', '-q', '-m', 'chore: version 0.1.1');
      git(origin, 'tag', '-a', '-m', 'release', 'v0.1.1');
    }, 'v0.1.1', clone => {
      const result = runNotes(clone, 'v0.1.1', ['v0.1.0']);
      assert.equal(result.status, 0, result.stderr);
      assert.ok(result.notes.startsWith('Version 0.1.1, after 0.1.0. Rule `fix`: '), result.notes);
      assert.ok(result.notes.includes('_2 of 2 commits shown; '), result.notes);
      assert.equal(result.notes.includes('### Features'), false, 'the feature belongs to the release before');
    });
  });

  // Qodo local review finding 27adf087: the highest version tag in the whole history is not the
  // previous release when a side branch brought a higher one in.
  test('the previous release is the nearest version tag on the first-parent line (criterion 4)', () => {
    inRepository(origin => {
      commit(origin, 'a.txt', 'feat: one');
      git(origin, 'tag', 'v0.1.0');
      git(origin, 'switch', '-q', '-c', 'side', 'HEAD~1');
      commit(origin, 's.txt', 'fix: on the side');
      git(origin, 'tag', 'v0.9.0');
      git(origin, 'switch', '-q', 'main');
      git(origin, 'merge', '-q', '--no-ff', '-m', "Merge branch 'side'", 'side');
      writeFileSync(path.join(origin, 'package.json'), '{ "version": "0.1.1" }\n');
      git(origin, 'add', 'package.json');
      git(origin, 'commit', '-q', '-m', 'chore: version 0.1.1');
      git(origin, 'tag', 'v0.1.1');
    }, 'v0.1.1', clone => {
      const result = runNotes(clone, 'v0.1.1', ['v0.1.0', 'v0.9.0']);
      assert.equal(result.status, 0, result.stderr);
      assert.ok(result.notes.startsWith('Version 0.1.1, after 0.1.0. Rule `fix`: '), result.notes);
      assert.ok(result.notes.includes('on the side'));
    });
  });

  test('of two earlier releases the nearer one counts, not the higher one (criterion 4)', () => {
    inRepository(origin => {
      commit(origin, 'a.txt', 'feat: one');
      git(origin, 'tag', 'v0.2.0');
      commit(origin, 'b.txt', 'fix: two');
      git(origin, 'tag', 'v0.1.5');
      commit(origin, 'c.txt', 'fix: three');
      writeFileSync(path.join(origin, 'package.json'), '{ "version": "0.1.6" }\n');
      git(origin, 'add', 'package.json');
      git(origin, 'commit', '-q', '-m', 'chore: version 0.1.6');
      git(origin, 'tag', 'v0.1.6');
    }, 'v0.1.6', clone => {
      const result = runNotes(clone, 'v0.1.6', ['v0.2.0', 'v0.1.5']);
      assert.equal(result.status, 0, result.stderr);
      assert.ok(result.notes.startsWith('Version 0.1.6, after 0.1.5. '), result.notes);
    });
  });

  // Qodo local review finding d78dd321.
  test('a version tag without a release is not a previous release (criterion 4)', () => {
    inRepository(origin => {
      commit(origin, 'a.txt', 'feat: one');
      git(origin, 'tag', 'v0.2.0');
      commit(origin, 'b.txt', 'fix: two');
      git(origin, 'tag', 'v0.1.0');
    }, 'v0.1.0', clone => {
      // v0.2.0 was the wrong number: its run was refused and it has no release.
      const result = runNotes(clone, 'v0.1.0', []);
      assert.equal(result.status, 0, result.stderr);
      assert.ok(result.notes.startsWith('Version 0.1.0, after 0.0.0. Rule `feat`: '), result.notes);
      assert.ok(result.notes.includes('_3 of 3 commits shown; '), result.notes);
    });
  });

  test('a tag that has a release already, and a tag with no commit since the last release, are refused with a message (criterion 4)', () => {
    inRepository(origin => {
      commit(origin, 'a.txt', 'feat: one');
      git(origin, 'tag', 'v0.1.0');
      git(origin, 'tag', 'v0.1.1');
    }, 'v0.1.1', clone => {
      const again = runNotes(clone, 'v0.1.0', ['v0.1.0']);
      assert.equal(again.status, 1);
      assert.equal(again.stderr, 'error: tag v0.1.0 has a release already\n');
      const empty = runNotes(clone, 'v0.1.1', ['v0.1.0']);
      assert.equal(empty.status, 1);
      assert.equal(empty.stderr, 'error: there is no commit between v0.1.0 and v0.1.1\n');
      assert.equal(empty.output, '');
    });
  });

  // Qodo local review finding f9b33850: these two stopped the step without a word.
  test('a tag that does not exist and a shallow clone are refused with a message (criterion 4)', () => {
    inRepository(origin => {
      commit(origin, 'a.txt', 'feat: one');
      git(origin, 'tag', 'v0.1.0');
    }, 'v0.1.0', clone => {
      const missing = runNotes(clone, 'v9.9.9');
      assert.equal(missing.status, 1);
      assert.equal(missing.stderr, 'error: there is no tag v9.9.9\n');
      assert.equal(missing.output, '');

      const shallow = path.join(clone, '..', 'shallow');
      git(path.join(clone, '..'), 'clone', '-q', '--depth', '1', `file://${path.join(clone, '..', 'origin')}`, shallow);
      const result = runNotes(shallow, 'v0.1.0');
      assert.equal(result.status, 1);
      assert.equal(result.stderr, 'error: the clone is shallow; the whole history is needed\n');
    });
  });

  test('a tag that is not the computed version makes no notes (criterion 4)', () => {
    inRepository(origin => {
      commit(origin, 'a.txt', 'feat: one');
      git(origin, 'tag', 'v0.2.0');
    }, 'v0.2.0', clone => {
      const result = runNotes(clone, 'v0.2.0');
      assert.equal(result.status, 1);
      assert.match(result.stderr, /error: tag v0\.2\.0 is not the version tracenotes computes from 0\.0\.0: 0\.1\.0 \(rule feat\)\n$/);
      assert.equal(result.output, '');
    });
  });

  test('a tag whose commit is not on main makes no notes (criterion 4)', () => {
    inRepository(origin => {
      git(origin, 'switch', '-q', '-c', 'side');
      commit(origin, 'a.txt', 'feat: one');
      git(origin, 'tag', 'v0.1.0');
      git(origin, 'switch', '-q', 'main');
    }, 'v0.1.0', clone => {
      const result = runNotes(clone, 'v0.1.0');
      assert.equal(result.status, 1);
      assert.equal(result.stderr, 'error: the commit of tag v0.1.0 is not on the first-parent line of main\n');
      assert.equal(result.output, '');
    });
  });

  // PR 51 review finding 641219c0: a commit that reached main inside a merged branch is an
  // ancestor of main, but the next release would not find its tag on main's own line.
  test('a tag on a commit that came in through a merged branch makes no notes (criterion 4)', () => {
    inRepository(origin => {
      git(origin, 'switch', '-q', '-c', 'side');
      commit(origin, 'a.txt', 'feat: one');
      git(origin, 'tag', 'v0.1.0');
      git(origin, 'switch', '-q', 'main');
      commit(origin, 'b.txt', 'docs: words');
      git(origin, 'merge', '-q', '--no-ff', '-m', "Merge branch 'side'", 'side');
    }, 'v0.1.0', clone => {
      const result = runNotes(clone, 'v0.1.0');
      assert.equal(result.status, 1);
      assert.equal(result.stderr, 'error: the commit of tag v0.1.0 is not on the first-parent line of main\n');
      assert.equal(result.output, '');
    });
  });

  // PR 51 review finding ed5d4466: command substitution drops trailing line breaks, so a
  // version "0.1.0\n" in package.json compared equal to the tag.
  test('a package version with a line break at its end is not the tag (criterion 4)', () => {
    inRepository(origin => {
      writeFileSync(path.join(origin, 'package.json'), '{ "version": "0.1.0\\n" }\n');
      git(origin, 'add', 'package.json');
      git(origin, 'commit', '-q', '-m', 'feat: one');
      git(origin, 'tag', 'v0.1.0');
    }, 'v0.1.0', clone => {
      const result = runNotes(clone, 'v0.1.0');
      assert.equal(result.status, 1);
      assert.equal(result.stderr, 'error: package.json says version "0.1.0\\n", the tag is v0.1.0\n');
      assert.equal(result.output, '');
    });
  });

  test('a tag name that is not a version is refused before git is asked (criterion 4)', () => {
    inRepository(origin => {
      commit(origin, 'a.txt', 'feat: one');
      git(origin, 'tag', 'v0.1.0');
    }, 'v0.1.0', clone => {
      const result = runNotes(clone, 'v0.1.x');
      assert.equal(result.status, 1);
      assert.equal(result.stderr, 'error: the tag is not v<major>.<minor>.<patch>\n');
      assert.equal(result.output, '');
    });
  });
});
