#!/usr/bin/env node
/**
 * Release notes for a version tag (T-025). `.github/workflows/release.yml` runs it when the
 * human pushes a tag `vX.Y.Z`: tracenotes computes the version the commits since the previous
 * tag make, and renders their notes. The notes are written only when the tag is that version.
 *
 * Usage: `git log --format='%H%x1f%an%x1f%aI%x1f%B%x1e' <range> | node scripts/release.ts
 * --tag <vX.Y.Z> --current <x.y.z> --commit <sha> --package-version <x.y.z> --repo-url <url>
 * --out <file>`. `<file>` must not exist.
 * Exit codes: 0 the notes are written, 1 the input was refused and nothing was written, 2 usage.
 */
import { closeSync, openSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupGitLog, recommendVersion, renderMarkdown } from '../src/index.ts';
import { checkRepoUrl } from '../src/render.ts';
import { readWholeHistory, reason, shown } from './history.ts';

/** What the notes of a release are made from. */
export interface ReleaseInput {
  /** The commits of the release as a git log stream, newest first: previous tag to this tag. */
  stream: string;
  /** The tag being released, `v<major>.<minor>.<patch>`, as received. */
  tag: string;
  /** The version before this release, `<major>.<minor>.<patch>`; `0.0.0` for the first one. */
  current: string;
  /** The commit the tag points at: 40 lower-case hex characters, as received. */
  commit: string;
  /** The `version` of `package.json` at the tag. */
  packageVersion: string;
  /** Link base, `https://<host>/<owner>/<repo>`, as `render --repo-url` takes it. */
  repoUrl: string;
}

const TAG = /^v(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/;
const HEADING = '## Unreleased\n\n';
const USAGE =
  'Usage: git log --format=<log format> <range> | node scripts/release.ts --tag <vX.Y.Z> --current <x.y.z> ' +
  '--commit <sha> --package-version <x.y.z> --repo-url <url> --out <file>\n';

/**
 * Builds the notes of a release, or refuses.
 *
 * @param input The stream, the tag, the version before it, the tag's commit, the package
 *              version and the link base. Nothing is trimmed.
 * @returns The body of the release: one line with the version, the version before it, the rule
 *          tracenotes applied and how many commits triggered it; then what `tracenotes render`
 *          prints for the stream without its `## Unreleased` heading (the release has the tag
 *          as its title); then one closing line. Deterministic, no time.
 * @throws RangeError when the tag is not `v` and three numbers; the stream is not a whole
 *         history starting at `commit` (`readWholeHistory`); `current` or `repoUrl` is one the
 *         product rejects; the commits make no new version; the version tracenotes computes is
 *         not the tag's; the package version is not the tag's.
 */
export function releaseNotes(input: ReleaseInput): string {
  const { stream, tag, current, commit, packageVersion, repoUrl } = input;
  if (!TAG.test(tag)) throw new RangeError(`invalid tag ${shown(tag)}: expected v<major>.<minor>.<patch>`);
  const version = tag.slice(1);
  // The product's message for a rejected URL quotes the URL, and a URL can carry a token. This
  // command says what it expects and repeats nothing (PR 51 review finding 1b00b7e8).
  try {
    if (repoUrl === '') throw new RangeError('empty');
    checkRepoUrl(repoUrl);
  } catch {
    throw new RangeError('invalid repository URL: expected https://<host>/<owner>/<repo>');
  }

  const groups = groupGitLog(readWholeHistory(stream, commit));
  const recommendation = recommendVersion(groups, current);
  const rule = recommendation.rule.id;
  if (recommendation.bump === 'none') {
    throw new RangeError(`the commits since ${current} make no new version (rule ${rule})`);
  }
  if (recommendation.next !== version) {
    throw new RangeError(`tag ${tag} is not the version tracenotes computes from ${current}: ${recommendation.next} (rule ${rule})`);
  }
  if (packageVersion !== version) {
    throw new RangeError(`package.json says version ${shown(packageVersion)}, the tag is ${tag}`);
  }

  const markdown = renderMarkdown(groups, { repoUrl });
  // The heading is the product's fixed title. If it ever changes, this stops instead of
  // cutting something else off the notes.
  if (!markdown.startsWith(HEADING)) throw new RangeError('the rendered notes do not start with the heading "## Unreleased"');
  // Explain Every Bump (project rule 3): the rule and the commits that triggered it, by name.
  // A count alone cannot be checked by a reader (PR 51 review finding ecffb05e).
  const triggers = recommendation.triggers;
  const lead =
    `Version ${version}, after ${current}. Rule \`${rule}\`: ${recommendation.rule.description}\n\n` +
    `Triggered by ${triggers.length} ${triggers.length === 1 ? 'commit' : 'commits'}: ` +
    `${triggers.map(trigger => `[${trigger.shortSha}](${repoUrl}/commit/${trigger.sha})`).join(', ')}.`;
  const close = `Version and notes by [tracenotes](${repoUrl}), from the commits of this release.`;
  return `${lead}\n\n${markdown.slice(HEADING.length)}\n${close}\n`;
}

/** The options of the command, each given exactly once. */
interface Options {
  tag: string;
  current: string;
  commit: string;
  packageVersion: string;
  repoUrl: string;
  out: string;
}

/** Reads the arguments. Returns the options, or the one-line reason they are not usable. */
function readOptions(argv: string[]): Options | string {
  const names = new Map([
    ['--tag', 'tag'], ['--current', 'current'], ['--commit', 'commit'],
    ['--package-version', 'packageVersion'], ['--repo-url', 'repoUrl'], ['--out', 'out'],
  ] as const);
  const values: Partial<Options> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const arg = argv[i]!;
    const key = names.get(arg as '--tag');
    if (key === undefined) return `unknown option ${shown(arg)}`;
    if (values[key] !== undefined) return `${arg} given twice`;
    const value = argv[i + 1];
    if (value === undefined) return `${arg} needs a value`;
    values[key] = value;
  }
  const { tag, current, commit, packageVersion, repoUrl, out } = values;
  if (tag === undefined || current === undefined || commit === undefined || packageVersion === undefined || repoUrl === undefined || out === undefined) {
    return '--tag, --current, --commit, --package-version, --repo-url and --out are all required';
  }
  return { tag, current, commit, packageVersion, repoUrl, out };
}

/**
 * The command. Reads the stream from `stdin` as strict UTF-8, builds the notes, then writes.
 *
 * @param write Writes the text to the open file; the tests pass one that fails part-way.
 * @returns The exit code and the text for stderr. The output file must not exist: this run
 *          makes it with the exclusive flag, so nothing is written over and a link is not
 *          followed. Only a file this run made is removed when the write fails, so a second
 *          run at the same path is not refused for the first one's leftovers and nobody
 *          else's file is touched.
 */
export function main(
  argv: string[],
  stdin: Uint8Array,
  write: (fd: number, text: string) => void = (fd, text) => writeFileSync(fd, text),
): { code: number; stderr: string } {
  const options = readOptions(argv);
  if (typeof options === 'string') return { code: 2, stderr: `error: ${options}\n\n${USAGE}` };

  let notes: string;
  try {
    let stream: string;
    try {
      stream = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(stdin);
    } catch {
      throw new RangeError('the history on stdin is not valid UTF-8');
    }
    const { out: _out, ...input } = options;
    notes = releaseNotes({ stream, ...input });
  } catch (error) {
    return { code: 1, stderr: `error: ${reason(error)}\n` };
  }

  const out = path.resolve(options.out);
  const failed = (error: unknown) => ({ code: 1, stderr: `error: cannot write to ${shown(options.out)}: ${reason(error)}\n` });
  // Taking the path and writing to it are two steps, so that the clean-up knows whose file it
  // is: when the open fails, nothing at the path is this run's (it was there before, or its
  // directory is missing) and nothing is removed. When the open succeeds, the file is this
  // run's and a failed write removes it (Qodo local review findings 9b85b5c2, 29bcf32d).
  let fd: number;
  try {
    fd = openSync(out, 'wx', 0o644);
  } catch (error) {
    return failed(error);
  }
  try {
    write(fd, notes);
    closeSync(fd);
  } catch (error) {
    // A failed close counts as a failed write: exit 1 means there is no file (finding 2c8928b6).
    // The descriptor is closed again whichever step failed: after a failed close it may still
    // be open, and an open file cannot be removed on Windows (PR 51 review finding 360fcd5d).
    try { closeSync(fd); } catch { /* the first error is the one reported */ }
    try { rmSync(out, { force: true }); } catch { /* the first error is the one reported */ }
    return failed(error);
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
