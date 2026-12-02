/**
 * The checks a history must pass before the factory publishes anything made from it (T-041,
 * shared with the release since T-025). `tracenotes render` and `tracenotes version` exit 0 on
 * a stream they could not fully read: they count malformed records. A publishing step refuses
 * such a stream instead.
 */
import { parseGitLog, RECORD_SEPARATOR } from '../src/index.ts';
import type { GitLogResult } from '../src/index.ts';

const COMMIT = /^[0-9a-f]{40}$/;

/**
 * Shows a value from the input inside a one-line message: JSON quoting, and every character
 * outside printable ASCII as a backslash-u escape, so the value cannot start a second line.
 */
export function shown(value: string): string {
  return JSON.stringify(value).replace(/[^\x20-\x7e]/g, ch => `${String.fromCodePoint(0x5c)}u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/** Tells whether a value is a full commit SHA: 40 lower-case hex characters, as received. */
export function isCommit(value: string): boolean {
  return COMMIT.test(value);
}

/**
 * Reads a git log stream that must be a whole history starting at one commit.
 *
 * @param stream A git log stream in the format `tracenotes log` documents, newest commit first.
 * @param commit The commit the stream must start at: 40 lower-case hex characters, as received.
 * @returns The parsed stream: every record is a commit, none is malformed.
 * @throws RangeError when the commit is not 40 lower-case hex characters, the stream is empty,
 *         does not end with a record terminator (and at most one line break after it), has a
 *         malformed record or a record that is not a commit, or its first commit is not
 *         `commit`.
 */
export function readWholeHistory(stream: string, commit: string): GitLogResult {
  if (!isCommit(commit)) {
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
  return log;
}

/** An error's own message on one line; a system error keeps its code. */
export function reason(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/[^\x20-\x7e]/g, ch => `${String.fromCodePoint(0x5c)}u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
}
