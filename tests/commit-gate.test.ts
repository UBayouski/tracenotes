import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// tickets/T-042-commit-check-gate.md
// The required `check` job runs tracenotes on the commits of the pull request. The first group
// keeps the step from disappearing or losing a part it needs. The second group runs the step's
// own script, taken from the workflow file, in a git repository built for the test.
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workflow = readFileSync(path.join(repoRoot, '.github', 'workflows', 'check.yml'), 'utf8').split(/\r?\n/);
const cli = path.join(repoRoot, 'src', 'cli.ts');

const STEP_NAME = 'tracenotes checks the commits of this pull request';

/** The lines of one step: from its `- name:` line to the line before the next step or the end. */
function stepLines(name: string): string[] {
  const start = workflow.findIndex(line => line === `      - name: ${name}`);
  if (start === -1) return [];
  const rest = workflow.slice(start + 1);
  const next = rest.findIndex(line => /^ {6}- /.test(line) || /^ {0,5}\S/.test(line));
  return [workflow[start]!, ...(next === -1 ? rest : rest.slice(0, next))];
}

/** The lines of the step's `run: |` script, without the key line and without its indentation. */
function runScript(step: string[]): string[] {
  const start = step.findIndex(line => /^ {8}run: \|[ \t]*$/.test(line));
  if (start === -1) return [];
  const rest = step.slice(start + 1);
  const end = rest.findIndex(line => line !== '' && !line.startsWith('          '));
  return (end === -1 ? rest : rest.slice(0, end)).map(line => line.slice(10));
}

const step = stepLines(STEP_NAME);
const script = runScript(step);

describe('the commit check in check.yml', () => {
  test('the step exists and runs only for a pull request, on the Linux job (criteria 1, 2)', () => {
    assert.notEqual(step.length, 0, `no step named "${STEP_NAME}"`);
    assert.ok(
      step.includes("        if: github.event_name == 'pull_request' && matrix.os == 'ubuntu-latest'"),
      'the step needs its condition',
    );
  });

  test('it pipes the commits the pull request adds into tracenotes check (criterion 1)', () => {
    const text = script.join('\n');
    assert.match(text, /^range='HEAD\^1\.\.HEAD\^2'$/m);
    assert.match(text, /git log --no-merges --format='%H%x1f%an%x1f%aI%x1f%B%x1e' "\$range"/);
    assert.match(text, /\| node src\/cli\.ts check --no-merge-skip$/m);
  });

  test('no expression is written into the script (criterion 3)', () => {
    assert.notEqual(script.length, 0);
    for (const line of script) assert.equal(line.includes('${{'), false, line);
  });

  test('a failing git command fails the step: bash with pipefail (criterion 3)', () => {
    // GitHub runs `shell: bash` as `bash --noprofile --norc -eo pipefail {0}`; without the key
    // the default shell on Linux is `bash -e {0}`, and a failed `git log` would be hidden by the
    // pipe.
    assert.ok(step.includes('        shell: bash'));
  });

  test('the checkout fetches the whole history and keeps no credential (criterion 3)', () => {
    const at = workflow.findIndex(line => /^ {6}- uses: actions\/checkout@/.test(line));
    assert.notEqual(at, -1);
    const block = workflow.slice(at + 1, at + 5);
    assert.equal(block[0], '        with:');
    assert.ok(block.includes('          fetch-depth: 0'));
    assert.ok(block.includes('          persist-credentials: false'));
  });

  test('typecheck and tests still run for every event and system (criterion 2)', () => {
    const at = workflow.indexOf('      - run: npm run check');
    assert.notEqual(at, -1);
    assert.equal(/^ {8}if:/.test(workflow[at + 1] ?? ''), false);
  });
});

// Qodo finding b7394c5f on pull request 46 (e2481b4b in the local reviews): a pull request
// retargeted to another base without a push kept the result it got against the old base.
describe('a retargeted pull request is checked again', () => {
  const BASE_CHANGED = "github.event.action != 'edited' || github.event.changes.base != null";

  test('the workflow listens to edits of a pull request', () => {
    assert.ok(workflow.includes('    types: [opened, reopened, synchronize, edited]'));
  });

  test('of the edits, only a change of the base runs the job', () => {
    const at = workflow.indexOf('  check:');
    assert.notEqual(at, -1);
    const job = workflow.slice(at + 1, workflow.indexOf('    steps:'));
    assert.ok(job.includes(`    if: ${BASE_CHANGED}`), 'the job needs its condition');
  });

  test('an edit of the title or body does not cancel a running check', () => {
    // Such an edit starts a run whose job is skipped. In the same concurrency group it would
    // cancel the run of the last push, so it gets a group of its own.
    const at = workflow.indexOf('concurrency:');
    assert.notEqual(at, -1);
    const group = workflow[at + 1] ?? '';
    assert.match(group, /^ {2}group: check-\$\{\{ github\.event\.pull_request\.number \|\| github\.sha \}\}/);
    assert.ok(
      group.endsWith("${{ github.event.action == 'edited' && github.event.changes.base == null && '-edit' || '' }}"),
      group,
    );
  });
});

// The script is bash and runs on the Linux job only. On Windows `bash` may be Git Bash, WSL or
// nothing, so these tests run where the step runs.
describe('the step script on a real repository', { skip: process.platform === 'win32' }, () => {
  /**
   * The environment of this process without any `GIT_` variable. git obeys `GIT_DIR`,
   * `GIT_WORK_TREE`, `GIT_INDEX_FILE` and the `GIT_CONFIG_` family before it looks at the
   * directory it runs in; a hook or `git rebase -x` sets them for the developer's repository.
   */
  function withoutGit(): NodeJS.ProcessEnv {
    return Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_')));
  }

  /** Runs git in `dir` with a fixed identity; throws with git's message when it fails. */
  function git(dir: string, ...args: string[]): string {
    const identity = ['-c', 'user.name=Ada', '-c', 'user.email=ada@example.com', '-c', 'commit.gpgsign=false'];
    const result = spawnSync('git', [...identity, ...args], { cwd: dir, encoding: 'utf8', env: withoutGit() });
    assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
    return result.stdout.trim();
  }

  function commit(dir: string, file: string, message: string): void {
    writeFileSync(path.join(dir, file), `${message}\n`);
    git(dir, 'add', file);
    git(dir, 'commit', '-q', '-m', message);
  }

  /**
   * Builds a repository as the workflow sees it: `main` with one commit, a branch with the given
   * commit messages on top of it, and HEAD detached at the merge commit of the two, first parent
   * `main`. `update` adds a commit to `main` and merges `main` into the branch first, as the
   * "Update branch" button does.
   */
  function pullRequest(messages: string[], update = false): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'tracenotes-gate-'));
    git(dir, 'init', '-q', '-b', 'main');
    commit(dir, 'base.txt', 'chore: base');
    git(dir, 'switch', '-q', '-c', 'work');
    messages.forEach((message, i) => commit(dir, `work-${i}.txt`, message));
    if (update) {
      git(dir, 'switch', '-q', 'main');
      commit(dir, 'later.txt', 'Journal updates');
      git(dir, 'switch', '-q', 'work');
      git(dir, 'merge', '-q', '--no-ff', '-m', "Merge branch 'main' into work", 'main');
    }
    git(dir, 'switch', '-q', '--detach', 'main');
    git(dir, 'merge', '-q', '--no-ff', '-m', 'Merge work into main', 'work');
    return dir;
  }

  /** Runs the step's script as GitHub does, with the path of the CLI made absolute. */
  function runStep(dir: string) {
    const text = script.join('\n').replace('node src/cli.ts', `node ${JSON.stringify(cli)}`);
    return spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', text], { cwd: dir, encoding: 'utf8', env: withoutGit() });
  }

  function inRepo(dir: string, body: () => void): void {
    try {
      body();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  test('conventional commits pass (criterion 1)', () => {
    const dir = pullRequest(['feat: one', 'fix(cli): two']);
    inRepo(dir, () => {
      const result = runStep(dir);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, 'checked 2: 2 passed, 0 failed, 0 skipped, 0 malformed\n');
    });
  });

  test('a commit without a conventional header fails the step and is named (criterion 1)', () => {
    const dir = pullRequest(['feat: one', 'Fixing Arnica findings']);
    inRepo(dir, () => {
      const result = runStep(dir);
      assert.equal(result.status, 1);
      assert.match(result.stdout, /^fail [0-9a-f]{7} "Fixing Arnica findings"\nchecked 2: 1 passed, 1 failed, 0 skipped, 0 malformed\n$/);
    });
  });

  // Qodo local review finding 28431eb9.
  test('an ordinary commit titled "Merge ..." is checked, not skipped (criterion 1)', () => {
    const dir = pullRequest(['feat: one', 'Merge feature branch']);
    inRepo(dir, () => {
      const result = runStep(dir);
      assert.equal(result.status, 1);
      assert.match(result.stdout, /^fail [0-9a-f]{7} "Merge feature branch"\n/);
    });
  });

  test('a real merge of the base into the branch is left out, and so are the base commits it brings (criterion 1)', () => {
    const dir = pullRequest(['feat: one'], true);
    inRepo(dir, () => {
      const result = runStep(dir);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.equal(result.stdout, 'checked 1: 1 passed, 0 failed, 0 skipped, 0 malformed\n');
    });
  });

  // Qodo local review finding 12ee2774.
  test('a pull request that adds no commit of its own is green and says so (criterion 1)', () => {
    const dir = pullRequest([]);
    inRepo(dir, () => {
      // The branch is behind `main` and has nothing of its own. `git merge --no-ff` of such a
      // branch makes no commit, so the merge commit is built by hand.
      git(dir, 'switch', '-q', 'main');
      commit(dir, 'later.txt', 'Journal updates');
      const tree = git(dir, 'rev-parse', 'HEAD^{tree}');
      const merge = git(dir, 'commit-tree', tree, '-p', 'main', '-p', 'work', '-m', 'Merge work into main');
      git(dir, 'switch', '-q', '--detach', merge);
      const result = runStep(dir);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, "no commits to check in HEAD^1..HEAD^2\n");
    });
  });

  // Qodo local review finding f37ac81f: run from a git hook or `git rebase -x`, the caller's
  // GIT_DIR and friends would send these commands to the developer's own repository.
  test('the test repository is not the one GIT_DIR of the caller names', () => {
    const outside = mkdtempSync(path.join(tmpdir(), 'tracenotes-gate-env-'));
    const elsewhere = path.join(outside, 'elsewhere.git');
    const before = process.env.GIT_DIR;
    process.env.GIT_DIR = elsewhere;
    let dir: string | undefined;
    try {
      dir = pullRequest(['feat: one']);
      assert.equal(existsSync(elsewhere), false, 'git followed GIT_DIR of the caller');
      assert.equal(existsSync(path.join(dir, '.git')), true);
      const result = runStep(dir);
      assert.equal(result.stdout, 'checked 1: 1 passed, 0 failed, 0 skipped, 0 malformed\n', result.stderr);
    } finally {
      if (before === undefined) delete process.env.GIT_DIR;
      else process.env.GIT_DIR = before;
      rmSync(outside, { recursive: true, force: true });
      if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a checkout that is not a merge commit fails the step (criterion 3)', () => {
    const dir = pullRequest(['feat: one']);
    inRepo(dir, () => {
      git(dir, 'switch', '-q', '--detach', 'work');
      const result = runStep(dir);
      assert.notEqual(result.status, 0);
      assert.equal(result.stdout, '');
    });
  });
});
