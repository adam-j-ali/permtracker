/* eslint-disable security/detect-non-literal-fs-filename -- every path is the folder the developer named and a sha1 */
/**
 * A development server's reads, kept in a folder for a few hours and shared by every copy on the machine.
 *
 * A copy reads the live database through the tunnel, and each one opened on the same pages sends the same heavy reads.
 * Four copies at once, beside a release's empty page cache and a rebuild, held the live site's own reads past their
 * deadline (Dec 26 2026). With DEV_READ_CACHE naming a folder, the first copy to ask reads the database and the rest
 * read its answer.
 *
 * client.ts imports this only in its development branch, which a production build drops, so nothing here ships. The
 * folder holds raw rows, before any name is masked: it's made for its owner alone, and so is each file.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

type Row = Record<string, unknown>;

export const KEPT_MS = 6 * 60 * 60 * 1000;

/** Where answers are kept: DEV_READ_CACHE on a development server, a whole path; null anywhere else. */
export function devReadFolder(env: Record<string, string | undefined> = process.env): string | null {
  const folder = env.DEV_READ_CACHE?.trim();
  return env.NODE_ENV === "development" && folder && isAbsolute(folder) ? folder : null;
}

const going = new Map<string, Promise<Row[]>>();

/** The answer kept in `file`, or null when there's none, it's too old, or it can't be read as rows. */
async function kept(file: string): Promise<Row[] | null> {
  try {
    if (Date.now() - (await stat(file)).mtimeMs >= KEPT_MS) return null;
    const got: unknown = JSON.parse(await readFile(file, "utf8"));
    return Array.isArray(got) ? (got as Row[]) : null;
  } catch {
    return null;
  }
}

/** JSON gives a text, a number or a null back as it was; a row holding anything else (a blob, a bigint) isn't kept. */
const keepable = (rows: readonly Row[]) =>
  rows.every((r) => Object.values(r).every((v) => v === null || typeof v === "string" || (typeof v === "number" && Number.isFinite(v))));

/** Written beside its name, then renamed, so another copy never reads half a file. A failure costs only the next read. */
async function keep(folder: string, file: string, rows: Row[]): Promise<void> {
  const part = `${file}.${randomUUID()}.part`;
  try {
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await writeFile(part, JSON.stringify(rows), { mode: 0o600 });
    await rename(part, file);
  } catch {
    try {
      await rm(part, { force: true });
    } catch {
      // A half-written file has a name of its own, so nothing reads it.
    }
  }
}

/**
 * The statement's answer: the kept one, the one this process is already reading, or a new read. A failed read throws as
 * it came and is never kept.
 */
export async function devRead(
  home: string,
  sql: string,
  args: readonly unknown[],
  read: () => Promise<Row[]>,
  env: Record<string, string | undefined> = process.env,
): Promise<Row[]> {
  const folder = devReadFolder(env);
  if (!folder) return read();
  const values = args.map((a) => (typeof a === "bigint" ? `${a}n` : a));
  const key = createHash("sha1").update(JSON.stringify([home, sql, values])).digest("hex");
  const file = join(folder, `${key}.json`);
  const asked = going.get(file);
  if (asked) return asked;
  const run = (async () => {
    const held = await kept(file);
    if (held) return held;
    const rows = await read();
    if (keepable(rows)) await keep(folder, file, rows);
    return rows;
  })().finally(() => going.delete(file));
  going.set(file, run);
  return run;
}
