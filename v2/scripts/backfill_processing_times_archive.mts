/**
 * DOL's processing-times readings before this site kept its own (Aug 20 2026), from the Internet Archive's copies of
 * DOL's page: DOL overwrites the page at each update, so the Archive is the only record of the earlier ones. Each
 * distinct capture (the Archive's CDX index, one per content digest) is read in its original bytes, one request every
 * 3 seconds, parsed by the live parser or, for the layouts before Dec 2024, its PERM half alone
 * (parseArchivedProcessingTimes), and kept once per pair of DOL dates, citing its capture (src/lib/dolArchive.ts).
 * Stored beside the live ingest's readings with INSERT OR IGNORE, never over one, and nothing from the first DOL date
 * the live ingest kept. No packages: it talks to sqld's HTTP pipeline as scripts/lib_db.py does, so it runs on the
 * server, where the repository has no node_modules (the live ingest runs in a GitHub workflow that installs them).
 *
 *   node --experimental-strip-types scripts/backfill_processing_times_archive.mts [--dry-run] [--limit N]
 */
import { existsSync, readFileSync } from "node:fs";

import { parseArchivedProcessingTimes } from "../convex/lib/dolProcessingTimes.ts";
import { archivedReadings, DOL_PAGE, rawCaptureUrl } from "../src/lib/dolArchive.ts";

const UA = "PERM Tracker research (+https://permtracker.app)";
const GAP_MS = 3000;
const DRY = process.argv.includes("--dry-run");
// --limit N: only the first N captures, for a trial run.
const LIMIT = Number(process.argv[process.argv.indexOf("--limit") + 1]) || Infinity;

function env(...names: string[]): string {
  const raw = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : "";
  for (const name of names) {
    const value = process.env[name];
    if (value) return value;
    for (const line of raw.split("\n")) {
      if (line.startsWith(name + "=")) return line.slice(name.length + 1).trim();
    }
  }
  throw new Error(`none of ${names.join(", ")} is set`);
}

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

async function fetchText(url: string): Promise<string> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.ok) return await res.text();
    if (![429, 502, 503, 504].includes(res.status)) throw new Error(`${res.status} from the Archive`);
    await sleep(30_000 * (attempt + 1));
  }
  throw new Error("the Archive kept refusing");
}

const cdx = JSON.parse(
  await fetchText(
    `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(DOL_PAGE.replace(/^https:\/\//, ""))}` +
      "&output=json&fl=timestamp&filter=statuscode:200&collapse=digest",
  ),
) as string[][];
const stamps = cdx.slice(1).map((r) => r[0]!).slice(0, LIMIT);

type Arg = string | number;
const DB_URL = env("DATABASE_URL", "TURSO_DATABASE_URL").replace(/^libsql:/, "https:").replace(/\/$/, "");
const DB_TOKEN = env("DATABASE_AUTH_TOKEN", "TURSO_AUTH_TOKEN");

/** One request to sqld's HTTP pipeline, in one transaction; each statement's first column of each row. */
async function pipeline(stmts: { sql: string; args?: Arg[] }[]): Promise<(string | null)[][]> {
  const value = (a: Arg) => (typeof a === "number" ? { type: "integer", value: String(Math.round(a)) } : { type: "text", value: a });
  const requests = [
    { type: "execute", stmt: { sql: "BEGIN" } },
    ...stmts.map((s) => ({ type: "execute", stmt: { sql: s.sql, args: (s.args ?? []).map(value) } })),
    { type: "execute", stmt: { sql: "COMMIT" } },
    { type: "close" },
  ];
  const res = await fetch(`${DB_URL}/v2/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${DB_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ requests }),
  });
  if (!res.ok) throw new Error(`the database answered ${res.status}`);
  const out = (await res.json()) as { results: { type: string; error?: { message: string }; response?: { result?: { rows?: { value?: string }[][] } } }[] };
  const bad = out.results.find((r) => r.type === "error");
  if (bad) throw new Error(`the database refused: ${bad.error?.message ?? "an error"}`);
  return out.results.slice(1, 1 + stmts.length).map((r) => (r.response?.result?.rows ?? []).map((row) => row[0]?.value ?? null));
}

const [firstOwn] = await pipeline([{ sql: "SELECT MIN(perm_as_of) FROM processing_time_readings" }]);
const ownFrom = firstOwn?.[0] ?? null;

const parsed: { ts: string; snap: ReturnType<typeof parseArchivedProcessingTimes> }[] = [];
const failed: Record<string, number> = {};
for (const ts of stamps) {
  await sleep(GAP_MS);
  try {
    parsed.push({ ts, snap: parseArchivedProcessingTimes(await fetchText(rawCaptureUrl(ts))) });
  } catch (err) {
    const why = String((err as Error).message).replace(/"[^"]*"/g, '"..."').slice(0, 90);
    failed[why] = (failed[why] ?? 0) + 1;
  }
}

const readings = archivedReadings(parsed, ownFrom);
console.log(`${stamps.length} captures, ${parsed.length} read, ${stamps.length - parsed.length} not; ` +
  `${readings.length} readings before ${ownFrom ?? "(none of our own yet)"}, ` +
  `${new Set(readings.map((r) => r.permAsOf)).size} PERM dates, from ${readings[0]?.permAsOf} to ${readings.at(-1)?.permAsOf}`);
for (const [why, n] of Object.entries(failed)) console.log(`  not read (${n}): ${why}`);

if (!DRY && readings.length) {
  const latestPerDate = new Map(readings.map((r) => [r.permAsOf, r]));
  await pipeline([
    ...readings.map((r) => ({
      sql: "INSERT OR IGNORE INTO processing_time_readings (perm_as_of, pwd_as_of, json, fetched_at) VALUES (?, ?, ?, ?)",
      args: [r.permAsOf, r.pwdAsOf, r.json, r.capturedAt],
    })),
    ...[...latestPerDate.values()].map((r) => ({
      sql: "INSERT OR IGNORE INTO processing_times (perm_as_of, json, fetched_at) VALUES (?, ?, ?)",
      args: [r.permAsOf, r.json, r.capturedAt],
    })),
  ]);
  const [count, low] = await pipeline([
    { sql: "SELECT COUNT(*) FROM processing_time_readings" },
    { sql: "SELECT MIN(perm_as_of) FROM processing_time_readings" },
  ]);
  console.log(`stored: processing_time_readings now ${count?.[0]} readings from ${low?.[0]}`);
}
