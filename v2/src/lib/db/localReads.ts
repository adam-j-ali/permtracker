import "server-only";

import { spawn as spawnProcess, type ChildProcess } from "node:child_process";

import { ReadCosts, SLOW_READ_MS } from "./readCosts";
import { READS_LINE, ReadTally, shapeOf } from "./readTally";

/**
 * Reads straight from the database file, for a web copy on the same server as the database.
 *
 * Every read through sqld's HTTP interface opens a fresh SQLite connection: about 6 ms for `SELECT 1`, more under
 * load, and sqld served those requests close to one at a time (40 at once took 254 ms). A page build makes about
 * 40 reads, so on Nov 8 2026 that overhead was most of a 0.36 s employer build and two thirds of a CPU core. The
 * same reads on a connection kept open take 0.002 to 2 ms.
 *
 * Set DATABASE_LOCAL_PATH (and DATABASE_LCA_LOCAL_PATH for the LCA database) to the database file and reads go
 * here; unset (every build machine, local development), nothing changes. The file is opened read-only with
 * `query_only` on, so the page layer still can't write, as with the read-only HTTP token. Writes stay on sqld.
 *
 * The reads run in a small pool of child processes, because node:sqlite is synchronous and one slow scan on the main
 * thread would hold up every request the copy is serving. Processes, not worker threads: a thread can't be stopped
 * inside a native SQLite call, so a runaway read would spin a core for good, while a process can always be killed.
 * A read past its deadline kills its process and a fresh one takes its place. The deadline runs from when the read
 * was asked, as it did on the HTTP path, so a read waiting behind slow ones is bounded too. Any other failure here is
 * the caller's cue to read through sqld instead, so a problem with the file costs speed, never a page.
 *
 * Each process keeps its connection open, and checks the file's inode on every read: a restore or a rollback puts a
 * new file in place by rename, and a kept-open handle would otherwise go on reading the old one until a restart.
 */

export type LocalHome = "main" | "lca" | "search" | "courts";

/** The setting that names each home's file: the two databases', the case index's own (Dec 2 2026) and the immigration
 *  court cases' (Dec 27 2026). The last two are files no database server holds. */
const PATH_SETTING: Record<LocalHome, string> = {
  main: "DATABASE_LOCAL_PATH",
  lca: "DATABASE_LCA_LOCAL_PATH",
  search: "DATABASE_SEARCH_LOCAL_PATH",
  courts: "DATABASE_COURTS_LOCAL_PATH",
};

/** The file a copy reads directly for `home`. */
export function localPathFor(home: LocalHome): string | undefined {
  return process.env[PATH_SETTING[home]] || undefined;
}

export interface LocalResult {
  columns: string[];
  rows: unknown[][];
}

/** A read that ran past its deadline: not retried through sqld, which would wait as long again. */
export class LocalDeadlineError extends Error {}

// Plain CommonJS run with \`node -e\`, so no bundler has to find a second entry file.
const WORKER_SOURCE = `
const { DatabaseSync } = require("node:sqlite");
const { statSync } = require("node:fs");
const open = new Map();
function conn(path) {
  const ino = statSync(path).ino;
  let c = open.get(path);
  if (c && c.ino !== ino) {
    // Another file now sits at this path (a restore, a rollback): read that one.
    try { c.db.close(); } catch {}
    open.delete(path);
    c = undefined;
  }
  if (!c) {
    const db = new DatabaseSync(path, { readOnly: true });
    db.exec("PRAGMA query_only = 1");
    c = { db, stmts: new Map(), ino };
    open.set(path, c);
  }
  return c;
}
process.on("disconnect", () => process.exit(0));
process.on("message", ({ id, path, sql, args }) => {
  try {
    const c = conn(path);
    let st = c.stmts.get(sql);
    if (!st) {
      st = c.db.prepare(sql);
      st.setReturnArrays(true);
      if (c.stmts.size >= 500) c.stmts.delete(c.stmts.keys().next().value);
      c.stmts.set(sql, st);
    }
    const rows = st.all(...args);
    process.send({ id, columns: st.columns().map((col) => col.name), rows });
  } catch (e) {
    process.send({ id, error: String((e && e.message) || e) });
  }
});
`;

interface Job {
  id: number;
  path: string;
  sql: string;
  /** The statement with its values blanked (shapeOf): what its cost is remembered by. */
  shape: string;
  args: unknown[];
  deadlineMs: number;
  /** When the read was asked: its deadline counts from here, the wait for a free process included. */
  askedAt: number;
  /** When a process took it; unset while it waits. */
  startedAt?: number;
  resolve: (r: LocalResult) => void;
  reject: (e: Error) => void;
}

interface Slot {
  worker: ChildProcess;
  job: Job | null;
  timer: ReturnType<typeof setTimeout> | null;
  /** Started beside the pool's own readers for the quick reads alone (startSpare). */
  spare: boolean;
}

/**
 * One pool of readers and one queue for each database file. With one pool for both, a big employer's LCA reads
 * (about 190,000 rows each for Amazon) held both readers while the page's cheap main-database reads waited behind
 * them: on Nov 16 2026 one waited 20 s and a visitor got a 500. Now a slow read of one database can only hold up
 * reads of that one.
 */
interface Pool {
  slots: Slot[];
  queue: Job[];
  /** Reads that held a reader for HELD_MS or more, kept for HELD_FOR_MS after they ended. */
  held: { sql: string; ranMs: number; endedAt: number }[];
  /** What its readers' time goes to, by statement, for the hourly line in the log. */
  tally: ReadTally;
  /** How long each statement usually holds a reader. */
  costs: ReadCosts;
  /** The next look at whether the reads still waiting need a spare reader. */
  look: ReturnType<typeof setTimeout> | null;
}

/** Readers per database file. The court cases get one: a long list of them waits for the last, and nothing else does. */
const WORKERS = Math.max(1, Number(process.env.DATABASE_LOCAL_WORKERS) || 2);
const readersOf = (path: string) => (path === localPathFor("courts") ? 1 : WORKERS);
const homeAt = (path: string) => (Object.keys(PATH_SETTING) as LocalHome[]).find((home) => localPathFor(home) === path) ?? path;
const pools = new Map<string, Pool>();
let nextId = 1;

function poolFor(path: string): Pool {
  let pool = pools.get(path);
  if (!pool) {
    pool = { slots: [], queue: [], held: [], tally: new ReadTally(homeAt(path), Date.now()), costs: new ReadCosts(), look: null };
    for (let i = readersOf(path); i > 0; i--) pool.slots.push(spawn(pool));
    pools.set(path, pool);
  }
  return pool;
}

function spawn(pool: Pool, spare = false): Slot {
  const worker = spawnProcess(process.execPath, ["--no-warnings", "-e", WORKER_SOURCE], {
    stdio: ["ignore", "inherit", "inherit", "ipc"],
    serialization: "advanced",
  });
  worker.unref();
  worker.channel?.unref();
  const slot: Slot = { worker, job: null, timer: null, spare };
  worker.on("message", (m: { id: number; columns?: string[]; rows?: unknown[][]; error?: string }) => {
    const job = slot.job;
    if (!job || job.id !== m.id) return;
    finish(pool, slot);
    if (m.error !== undefined) job.reject(new Error(`local read failed: ${m.error}`));
    else job.resolve({ columns: m.columns ?? [], rows: m.rows ?? [] });
    pump(pool);
  });
  // A worker that dies takes only its own read with it; the read goes through sqld and a new worker takes the slot.
  const lost = (why: string) => {
    const job = slot.job;
    finish(pool, slot);
    replace(pool, slot);
    job?.reject(new Error(`local read worker stopped: ${why}`));
    pump(pool);
  };
  worker.on("error", (e) => lost(String(e)));
  worker.on("exit", (code, signal) => {
    if (pool.slots.includes(slot)) lost(`exit ${code ?? signal}`);
  });
  return slot;
}

function finish(pool: Pool, slot: Slot): void {
  const now = Date.now();
  const { job } = slot;
  if (job?.startedAt !== undefined) {
    const ranMs = now - job.startedAt;
    if (ranMs >= HELD_MS) {
      pool.held = pool.held.filter((h) => now - h.endedAt < HELD_FOR_MS);
      pool.held.push({ sql: job.sql, ranMs, endedAt: now });
    }
    pool.costs.note(job.shape, ranMs);
    const line = pool.tally.add(job.shape, ranMs, job.startedAt - job.askedAt, now);
    if (line) console.warn(READS_LINE + JSON.stringify(line));
  }
  if (slot.timer) clearTimeout(slot.timer);
  slot.timer = null;
  slot.job = null;
}

/** Takes a stopped reader out of the pool, a fresh one in its place unless it was the spare. */
function replace(pool: Pool, slot: Slot): void {
  const i = pool.slots.indexOf(slot);
  if (i < 0) return;
  if (slot.spare) pool.slots.splice(i, 1);
  else pool.slots[i] = spawn(pool);
}

const seconds = (ms: number) => (Math.max(0, ms) / 1000).toFixed(1);

/**
 * A read past its deadline, saying which kind it was. One that never started waited behind other reads (a busy
 * server, or slow reads ahead of it: `waiting` is how many still wait); one that ran past it is a slow statement.
 * They call for different fixes, a precompute for the second, so the message tells them apart.
 */
function deadlineError(job: Job, waiting: number): LocalDeadlineError {
  const now = Date.now();
  const how =
    job.startedAt === undefined
      ? `never started, waited ${seconds(now - job.askedAt)} s, ${waiting} more waiting`
      : `ran ${seconds(now - job.startedAt)} s after waiting ${seconds(job.startedAt - job.askedAt)} s`;
  return new LocalDeadlineError(`database query deadline (${job.deadlineMs}ms, local read ${how}): ${job.sql.slice(0, 80)}`);
}

/** A read that kept its reader this long is worth naming when others were refused behind it. */
const HELD_MS = 1000;
/** As long as a refused read can have waited: whatever ended inside it may be what it waited for. */
const HELD_FOR_MS = 20_000;
/** At most one line in this time, so a burst of refusals writes one. */
const REFUSAL_LOG_MS = 1000;
let refusalLoggedAt = 0;

/** A statement for the log: its first 80 characters on one line, its arguments never. */
const named = (sql: string) => sql.replace(/\s+/g, " ").trim().slice(0, 80);

/**
 * Names what the readers were busy with when a read was refused unstarted. A slow read that ends inside its own
 * deadline leaves no error, so without this line nothing says what the refused ones waited for.
 */
function logRefusal(pool: Pool): void {
  const now = Date.now();
  if (now - refusalLoggedAt < REFUSAL_LOG_MS) return;
  refusalLoggedAt = now;
  const running = pool.slots.flatMap(({ job }) =>
    job?.startedAt === undefined ? [] : [`running ${seconds(now - job.startedAt)} s: ${named(job.sql)}`],
  );
  const ended = pool.held
    .filter((h) => now - h.endedAt < HELD_FOR_MS)
    .sort((a, b) => b.ranMs - a.ranMs)
    .slice(0, 4)
    .map((h) => `ran ${seconds(h.ranMs)} s, ended ${seconds(now - h.endedAt)} s ago: ${named(h.sql)}`);
  console.warn(`[db] reads refused unstarted, ${pool.queue.length} waiting; ${[...running, ...ended].join(" | ") || "no reader busy"}`);
}

/** A queued read whose deadline passed while it waited is refused, never started. */
function expireWaiting(pool: Pool, now: number): void {
  const { queue } = pool;
  for (let i = queue.length - 1; i >= 0; i--) {
    const job = queue[i] as Job;
    if (now - job.askedAt >= job.deadlineMs) {
      queue.splice(i, 1);
      logRefusal(pool);
      job.reject(deadlineError(job, queue.length));
    }
  }
}

/** A spare reader with nothing left to read stops after this long, so one busy spell starts it once. */
const SPARE_IDLE_MS = 60_000;

/** Whether a read is a slow one: its statement usually is, or one of it has been running that long now. */
function isSlow(pool: Pool, { shape }: Job): boolean {
  const now = Date.now();
  return pool.costs.slow(shape) || pool.slots.some(({ job }) => job?.shape === shape && job.startedAt !== undefined && now - job.startedAt >= SLOW_READ_MS);
}

/** Gives a free reader its next read: the one asked first, or for the spare one the first that's usually quick. */
function start(pool: Pool, slot: Slot): void {
  const i = slot.spare ? pool.queue.findIndex((job) => !isSlow(pool, job)) : 0;
  const job = i < 0 ? undefined : pool.queue.splice(i, 1)[0];
  if (!job) return;
  if (slot.timer) clearTimeout(slot.timer);
  slot.job = job;
  job.startedAt = Date.now();
  // One taken just before its deadline still gets a quick read's time: stopping it at once would cost its reader a restart
  // while the reads behind it wait.
  const left = Math.max(SLOW_READ_MS, job.deadlineMs - (job.startedAt - job.askedAt));
  slot.timer = setTimeout(() => {
    if (slot.job !== job) return;
    finish(pool, slot);
    replace(pool, slot);
    slot.worker.kill("SIGKILL");
    job.reject(deadlineError(job, pool.queue.length));
    pump(pool);
  }, left);
  slot.timer.unref?.();
  slot.worker.send({ id: job.id, path: job.path, sql: job.sql, args: job.args });
}

/**
 * Whether slow reads hold every reader while a quick one waits. Before Dec 27 2026 two long searches held both readers
 * of the case index, and every quick read of it, a page's own among them, waited them out or was refused at 20 s.
 */
function needsSpare(pool: Pool): boolean {
  return pool.slots.every(({ job, spare }) => !spare && job !== null && isSlow(pool, job)) && pool.queue.some((job) => !isSlow(pool, job));
}

/** Adds a reader for the quick reads alone, about 50 MB while it lives: it stops once it has had nothing to read for a while. */
function startSpare(pool: Pool): void {
  const slot = spawn(pool, true);
  pool.slots.push(slot);
  start(pool, slot);
}

function pump(pool: Pool): void {
  expireWaiting(pool, Date.now());
  for (const slot of pool.slots) {
    if (!slot.job) start(pool, slot);
    if (slot.spare && !slot.job && !slot.timer) {
      slot.timer = setTimeout(() => {
        replace(pool, slot);
        slot.worker.kill("SIGKILL");
      }, SPARE_IDLE_MS);
      slot.timer.unref?.();
    }
  }
  if (pool.queue.length && needsSpare(pool)) startSpare(pool);
  // A read that turns out slow says so only by still running, so the ones waiting behind it are looked at again.
  if (pool.queue.length && !pool.look) {
    pool.look = setTimeout(() => {
      pool.look = null;
      pump(pool);
    }, SLOW_READ_MS);
    pool.look.unref?.();
  }
}

/** libSQL's argument rules, so the same call means the same thing on either path. */
function bindable(v: unknown): unknown {
  if (typeof v === "boolean") return v ? 1 : 0;
  return v;
}

export function localRead(path: string, sql: string, args: unknown[], deadlineMs: number): Promise<LocalResult> {
  const pool = poolFor(path);
  const { queue } = pool;
  return new Promise<LocalResult>((resolve, reject) => {
    const job: Job = { id: nextId++, path, sql, shape: shapeOf(sql), args: args.map(bindable), deadlineMs, askedAt: Date.now(), resolve, reject };
    queue.push(job);
    pump(pool);
    // Still waiting at its deadline: refused then, not when a process frees up.
    if (queue.includes(job)) {
      const t = setTimeout(() => {
        const i = queue.indexOf(job);
        if (i < 0) return;
        queue.splice(i, 1);
        logRefusal(pool);
        job.reject(deadlineError(job, queue.length));
      }, deadlineMs);
      t.unref?.();
    }
  });
}

/** Rows as objects the way libSQL builds them: the first of two same-named columns wins. */
export function objectsOf(r: LocalResult): Record<string, unknown>[] {
  return r.rows.map((values) => {
    const o: Record<string, unknown> = {};
    r.columns.forEach((c, i) => {
      if (Object.hasOwn(o, c)) return;
      const v = values[i];
      o[c] = v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : v;
    });
    return o;
  });
}

/** Test hook: stop every reader process and forget the queues. */
export async function resetLocalReads(): Promise<void> {
  const old = [...pools.values()];
  pools.clear();
  for (const pool of old) {
    pool.queue.length = 0;
    for (const s of pool.slots) s.worker.kill("SIGKILL");
  }
}
