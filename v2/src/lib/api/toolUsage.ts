/**
 * How often each API endpoint and each assistant tool is called, and how often it found nothing.
 *
 * A TOTAL ONLY. A row is a UTC day, a door ("v1", "keyless" or "mcp") and the tool's own published name, with two
 * counts. It never holds what was asked, a case number, an employer, a key, an account or an address: a /v1 call is
 * filed under its path as the documentation writes it ("/cases/{caseNumber}"), and one that matches no documented path
 * is "other", so nothing a caller typed can reach the table. Whose calls they were is `api_usage`'s job (./usage.ts).
 *
 * Counts are added up in memory and written every half minute in one statement. Counting never blocks or fails an
 * answer: counts that can't be written are kept and tried again with a later call.
 */
import "server-only";

import { exec } from "@/lib/db/client";

import { ENDPOINTS } from "./openapi";

export type ToolDoor = "v1" | "keyless" | "mcp";

const FLUSH_MS = 30_000;
const RETRY_MS = 10 * 60_000;

const CREATE = `CREATE TABLE IF NOT EXISTS api_tool_calls (
  day TEXT NOT NULL,
  door TEXT NOT NULL,
  tool TEXT NOT NULL,
  calls INTEGER NOT NULL DEFAULT 0,
  found_nothing INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, door, tool)
)`;

const segments = (path: string) => path.split("/").filter(Boolean);
/** Every documented path, a fixed one before one with a blank in the same place. */
const PATHS = [...new Set(ENDPOINTS.map((e) => e.path))]
  .map((path) => ({ path, parts: segments(path) }))
  .sort((a, b) => a.path.split("{").length - b.path.split("{").length);

/** The documented path a /v1 address was asked by, or "other". Never a part the caller filled in. */
export function documentedPath(pathname: string): string {
  const asked = segments(pathname.replace(/^\/v1(?=\/|$)/, ""));
  return PATHS.find(({ parts }) => parts.length === asked.length && parts.every((p, i) => p.startsWith("{") || p === asked[i]))?.path ?? "other";
}

const pending = new Map<string, { calls: number; nothing: number }>();
let timer: ReturnType<typeof setTimeout> | null = null;
let table: Promise<unknown> | null = null;

function add(key: string, calls: number, nothing: number): void {
  const was = pending.get(key);
  pending.set(key, { calls: (was?.calls ?? 0) + calls, nothing: (was?.nothing ?? 0) + nothing });
}

function schedule(ms: number): void {
  if (timer) return;
  timer = setTimeout(() => void flush(), ms);
  timer.unref?.();
}

async function flush(): Promise<void> {
  timer = null;
  const batch = [...pending];
  if (batch.length === 0) return;
  pending.clear();
  try {
    table ??= exec(CREATE);
    await table;
    await exec(
      `INSERT INTO api_tool_calls (day, door, tool, calls, found_nothing) VALUES ${batch.map(() => "(?,?,?,?,?)").join(",")}
       ON CONFLICT (day, door, tool) DO UPDATE SET calls = calls + excluded.calls,
         found_nothing = found_nothing + excluded.found_nothing`,
      batch.flatMap(([k, n]) => [...k.split("\t"), n.calls, n.nothing]),
    );
  } catch (err) {
    table = null;
    for (const [k, n] of batch) add(k, n.calls, n.nothing);
    console.warn("[apiToolUsage] counts kept for a later write:", err instanceof Error ? err.message : err);
    schedule(RETRY_MS);
  }
}

/** Count one answered call. `tool` is a published tool name or `documentedPath`'s answer. */
export function countToolCall(door: ToolDoor, tool: string, foundNothing: boolean, now = new Date()): void {
  add(`${now.toISOString().slice(0, 10)}\t${door}\t${tool}`, 1, foundNothing ? 1 : 0);
  schedule(FLUSH_MS);
}

/** Test seam: write what's pending now. */
export function flushToolUsageForTests(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  return flush();
}

/** Test seam: forget every count. */
export function resetToolUsageForTests(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  table = null;
  pending.clear();
}
