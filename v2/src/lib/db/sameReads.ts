import "server-only";

import { statSync } from "node:fs";
import type { DatabaseSync, StatementSync } from "node:sqlite";

import type { LocalResult } from "./localReads";

/**
 * The answers a copy already read from a database file, kept until the file changes.
 *
 * Every page asks for the same few rows (how fresh each source is, the stored documents), over 300,000 such reads in
 * four hours on Dec 28 2026, and the file changes about twice a minute outside a sweep. SQLite says when: `PRAGMA
 * data_version` gives another number after any other connection's commit. An answer is kept under the number read
 * before it was asked, so while the number holds, the answer is the one the file would give now: nothing here is ever
 * older than a fresh read. The number is read on the caller's thread, a few microseconds; the reads stay in the
 * reader processes.
 */

/** Room for what a copy keeps of one file, in characters; the 626 smaller stored documents are 3 million together. */
export const KEPT_MAX = 12_000_000;
/** An answer larger than this is read each time: one would push out hundreds of small ones. */
export const ANSWER_MAX = 400_000;
/** What a value that isn't text counts for. */
const VALUE_SIZE = 8;

/** A statement whose answer changes with the clock or by chance, whatever the file holds. */
const CHANGES_ALONE = /'now'|\brandom\s*\(|\bcurrent_(?:date|time|timestamp)\b/i;

/** One database file as it was opened: a connection that only asks its number, and the answers kept under it. */
class Watched {
  private readonly number: StatementSync;
  private version = -1;
  private kept = new Map<string, { answer: LocalResult; size: number }>();
  private total = 0;

  constructor(
    readonly ino: number,
    private readonly db: DatabaseSync,
  ) {
    this.number = db.prepare("PRAGMA data_version");
  }

  /** The file's number now. A new one forgets every answer. */
  now(): number {
    const { data_version: version } = this.number.get() as { data_version: number };
    if (version !== this.version) {
      this.version = version;
      this.kept.clear();
      this.total = 0;
    }
    return version;
  }

  get(key: string): LocalResult | undefined {
    const one = this.kept.get(key);
    if (!one) return undefined;
    // The most lately used last, so the least used goes first when room runs out.
    this.kept.delete(key);
    this.kept.set(key, one);
    return one.answer;
  }

  keep(key: string, answer: LocalResult): void {
    const size = sizeOf(answer);
    if (size > ANSWER_MAX || this.kept.has(key)) return;
    this.kept.set(key, { answer, size: size + key.length });
    this.total += size + key.length;
    for (const [oldest, one] of this.kept) {
      if (this.total <= KEPT_MAX) break;
      this.kept.delete(oldest);
      this.total -= one.size;
    }
  }

  close(): void {
    this.db.close();
  }
}

const files = new Map<string, Watched>();

/** The file at `path`, opened anew when another one sits there (a restore, a rollback); null when it can't be opened. */
function watch(path: string): Watched | null {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the path is the server's own setting (localPathFor)
    const { ino } = statSync(path);
    const had = files.get(path);
    if (had?.ino === ino) return had;
    had?.close();
    files.delete(path);
    const { DatabaseSync: Database } = process.getBuiltinModule("node:sqlite");
    const file = new Watched(ino, new Database(path, { readOnly: true }));
    files.set(path, file);
    return file;
  } catch {
    return null;
  }
}

function sizeOf({ rows }: LocalResult): number {
  let size = 0;
  for (const row of rows) for (const v of row) size += typeof v === "string" ? v.length : v instanceof Uint8Array ? v.byteLength : VALUE_SIZE;
  return size;
}

/** The answer to `sql` from the file at `path`: the one kept while the file is unchanged, else `ask`'s, kept for the next. */
export async function sameRead(path: string, sql: string, args: unknown[], ask: () => Promise<LocalResult>): Promise<LocalResult> {
  const file = CHANGES_ALONE.test(sql) ? null : watch(path);
  if (!file) return ask();
  const asked = file.now();
  const key = `${sql}\u0000${JSON.stringify(args)}`;
  const had = file.get(key);
  if (had) return had;
  const answer = await ask();
  // The file may have changed, or been replaced, while this was read: it's kept only under the number it was asked at.
  if (files.get(path) === file && file.now() === asked) file.keep(key, answer);
  return answer;
}

/** Test hook: forget every answer and close the files. */
export function resetSameReads(): void {
  for (const file of files.values()) file.close();
  files.clear();
}
