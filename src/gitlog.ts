/**
 * Parse a `git log` stream into commits.
 *
 * Input contract (see tickets/T-002-read-git-log-stream.md):
 *
 *   git log --format='%H%x1f%an%x1f%aI%x1f%B%x1e' <range>
 *
 * Fields are separated by the ASCII unit separator (0x1F): full SHA, author name, author date
 * in ISO 8601, full message body. Records are terminated by the ASCII record separator (0x1E).
 *
 * Nothing vanishes: records that cannot be parsed are reported in `malformed` with a reason,
 * and `count` always equals `commits.length + malformed.length`.
 *
 * Framing versus records (T-040): every piece of the stream that is followed by a record
 * separator is a record, even an empty or whitespace-only one, which is reported as malformed
 * with the reason `empty record`. Only the piece after the last separator (usually the line
 * break git prints after the final terminator) is framing, and it is skipped when it is empty
 * or whitespace-only. A stream with no separator that is empty or whitespace-only is empty.
 */
import { parseCommit, type ParsedCommit } from './commit.ts';

export const RECORD_SEPARATOR = '\u001e';
export const FIELD_SEPARATOR = '\u001f';

export interface LoggedCommit {
  /** Full 40-character lowercase hex SHA. */
  sha: string;
  /** Author name as git printed it. */
  author: string;
  /** Author date as the ISO 8601 string git printed it. Never converted to a Date. */
  date: string;
  /** The parsed commit message. */
  message: ParsedCommit;
  /** Non-fatal problems with this record, such as a date that does not look like ISO 8601. */
  warnings: string[];
}

export interface MalformedRecord {
  /** The record text as it appeared in the stream, without the record terminator. */
  raw: string;
  /** Why it could not be turned into a commit. */
  reason: string;
}

export interface GitLogResult {
  commits: LoggedCommit[];
  malformed: MalformedRecord[];
  /** commits.length + malformed.length. */
  count: number;
}

const SHA_RE = /^[0-9a-f]{40}$/;
// Basic shape check only: YYYY-MM-DDTHH:MM:SS with optional fraction and a Z or ±HH:MM offset.
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/;

/**
 * Parse one record (the text between two record separators) into a commit or a malformed entry.
 */
function parseRecord(raw: string): LoggedCommit | MalformedRecord {
  // git prints a newline after each record, so the next record starts with "\n" (or "\r\n"
  // when a Windows shell re-encodes the pipe). Only that framing is removed. Any other leading
  // character, such as a space or tab, stays in the SHA field and fails validation below, so a
  // corrupted record is reported rather than silently accepted.
  const text = raw.replace(/^(?:\r?\n)+/, '');
  const fields = text.split(FIELD_SEPARATOR);
  if (fields.length < 4) {
    return { raw, reason: 'missing fields' };
  }
  const sha = fields[0] as string;
  const author = fields[1] as string;
  const date = fields[2] as string;
  // The message is everything after the third separator. Joining preserves content even if a
  // message somehow contains the field separator; the contract says it should not.
  const body = fields.slice(3).join(FIELD_SEPARATOR);

  if (!SHA_RE.test(sha)) {
    return { raw, reason: `invalid sha: ${JSON.stringify(sha)}` };
  }

  const warnings: string[] = [];
  if (!ISO_DATE_RE.test(date)) {
    warnings.push(`date does not look like ISO 8601: ${JSON.stringify(date)}`);
  }

  return { sha, author, date, message: parseCommit(body), warnings };
}

function isMalformed(entry: LoggedCommit | MalformedRecord): entry is MalformedRecord {
  return 'reason' in entry;
}

/**
 * Parse a git log stream.
 *
 * @param stream The raw text produced by the git command in the module comment.
 * @returns Commits in input order plus any records that could not be parsed. Never throws on
 *          string input. Every piece followed by a record separator is a record; an empty or
 *          whitespace-only one is malformed (`empty record`, raw unchanged). The piece after the
 *          last separator is framing and is skipped when empty or whitespace-only, so input
 *          without any separator that is empty or whitespace-only yields an empty result.
 */
export function parseGitLog(stream: string): GitLogResult {
  const commits: LoggedCommit[] = [];
  const malformed: MalformedRecord[] = [];

  // Windows PowerShell 5.1 prepends a UTF-8 byte order mark when piping to a native process.
  // It is stream framing, not part of the first SHA, so it is removed once here.
  const input = stream.startsWith('\uFEFF') ? stream.slice(1) : stream;

  const pieces = input.split(RECORD_SEPARATOR);
  pieces.forEach((raw, index) => {
    const terminated = index < pieces.length - 1;
    // The text after the final terminator is framing (usually "\n"), not a record.
    if (raw.trim().length === 0) {
      if (terminated) malformed.push({ raw, reason: 'empty record' });
      return;
    }
    const entry = parseRecord(raw);
    if (isMalformed(entry)) malformed.push(entry);
    else commits.push(entry);
  });

  return { commits, malformed, count: commits.length + malformed.length };
}
