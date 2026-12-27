import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { openJobsSql, parseOpenJobs, type OpenJobsFilters } from "@/lib/openJobs";

/**
 * The finder's open jobs, over the table the ingest makes: read from its own index, never a job that's closed, old or
 * abroad, and nothing at all from an employer withheld at its own request.
 */
const TODAY = "2026-12-26";
const ingest = readFileSync(join(process.cwd(), "scripts/ingest_job_boards.py"), "utf8");
const ddl = /\nDDL = \[\n([\s\S]*?)\n\]/.exec(ingest)![1]!
  .replace(/^\s*#.*$/gm, "")
  .replace(/"\s*\n\s*f?"/g, "")
  .replaceAll("{TABLE}", "job_openings")
  .match(/"[^"]+"/g)!
  .map((s) => s.slice(1, -1));

const db = new DatabaseSync(":memory:");
for (const sql of ddl) db.exec(sql);
db.exec(`CREATE TABLE employer_page_map (source_slug TEXT PRIMARY KEY, page_slug TEXT, page_kind TEXT);
  CREATE TABLE sponsor_index (slug TEXT PRIMARY KEY, name TEXT, perm_recent INTEGER, latest_filed TEXT, debarred INTEGER, parts TEXT);
  CREATE INDEX sponsor_index_find ON sponsor_index (slug, perm_recent, debarred, latest_filed, name);`);

const LISTS = "(employer_slug, system, board, name, main, listed)";
const EMPLOYERS: [slug: string, name: string | null, debarred: number][] = [["acme", "Acme Inc", 0], ["quiet-co", "Quiet Co", 0], ["barred", "Barred LLC", 1], ["never-filed", null, 0]];
for (const [slug, name, debarred] of EMPLOYERS) {
  db.prepare(`INSERT INTO job_lists ${LISTS} VALUES (?, 'lever', ?, ?, 1, 1)`).run(slug, `${slug}-jobs`, slug);
  db.prepare("INSERT INTO employer_page_map VALUES (?, ?, 'perm')").run(slug, slug);
  if (name) db.prepare("INSERT INTO sponsor_index VALUES (?, ?, 3, '2026-11-02', ?, '{}')").run(slug, name, debarred);
}
// A list two employers share, the second of them withheld.
db.exec(`INSERT INTO job_lists ${LISTS} VALUES ('acme', 'lever', 'shared-jobs', 'x', 1, 1), ('quiet-co', 'lever', 'shared-jobs', 'x', 0, 1)`);
let id = 0;
const job = (title: string, o: { board?: string; states?: string; us?: number | null; sponsor?: string | null; open?: number; read?: string } = {}) =>
  db.prepare("INSERT INTO job_openings (system, board, job_id, title, place, states, us, posted, url, sponsor, open, first_day, read_day, read_at) VALUES ('lever', ?, ?, ?, 'x', ?, ?, '2026-12-01', ?, ?, ?, '2026-12-01', ?, 1)")
    .run(`${o.board ?? "acme"}-jobs`, String(++id), title, o.states ?? ",CA,", o.us === undefined ? 1 : o.us, `https://jobs.example/${id}`, o.sponsor ?? null, o.open ?? 1, o.read ?? TODAY);
job("Software Engineer", { sponsor: "yes" });
job("Senior Engineering Manager (AI/ML)", { states: ",NY,remote,", sponsor: "no" });
job("Retail Associate", { states: "", us: null });
job("Closed Engineer", { open: 0 });
job("Engineer Abroad", { states: "", us: 0 });
job("Engineer Read Last Week", { read: "2026-12-22" });
job("Engineer, Quiet", { board: "quiet-co" });
job("Engineer, Shared", { board: "shared" });
job("Engineer, Barred", { board: "barred" });
job("Engineer, Never Filed", { board: "never-filed" });

const f = (params: Record<string, string>): OpenJobsFilters => parseOpenJobs(params, new Set(["CA", "NY"]));

describe("the open jobs' reads", () => {
  it("read the open jobs from their own index, and only one page of rows", () => {
    for (const params of [{}, { title: "senior engineer", state: "CA", says: "yes", page: "3" }, { state: "unclear", says: "unsaid" }, { state: "remote", says: "no" }]) {
      const q = openJobsSql(f(params), TODAY, ["lever/acme"]);
      const plan = (sql: string, args: (string | number)[]) => (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args) as { detail: string }[]).map((r) => r.detail).filter((d) => d.includes("job_openings"));
      expect(plan(q.counts, q.countArgs)).toEqual(["SCAN job_openings USING COVERING INDEX job_openings_open"]);
      expect(plan(q.page, q.pageArgs)).toEqual([
        "SCAN job_openings USING COVERING INDEX job_openings_open",
        "SEARCH job_openings USING INDEX sqlite_autoindex_job_openings_1 (system=? AND board=? AND job_id=?)",
      ]);
    }
  });
});

describe("what the open jobs view shows", () => {
  let openJobs: typeof import("../openJobs").openJobs;
  beforeAll(async () => {
    vi.resetModules();
    vi.stubEnv("WITHHELD_EMPLOYERS", "quiet-co|Quiet Co|Employer||4||QUIET CO");
    const { maskRowsIndexed, prepareStatement } = await import("@/lib/privacy/withheld");
    vi.doMock("../client", () => ({
      rows: async (sql: string, args: (string | number)[] = []) => {
        const asked = prepareStatement(sql, args);
        const got = db.prepare(asked.sql).all(...(asked.args as (string | number)[])) as Record<string, unknown>[];
        return maskRowsIndexed(got.map((r) => ({ ...r })), asked.ctx, { drop: false }).rows;
      },
    }));
    ({ openJobs } = await import("../openJobs"));
  });
  afterAll(() => {
    vi.doUnmock("../client");
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  const titles = async (params: Record<string, string>) => {
    const got = (await openJobs(f(params), TODAY))!;
    expect(got.jobs.length).toBe(got.total);
    return got.jobs.map((j) => j.title).sort();
  };

  it("leaves out a job that's closed, abroad or not read lately, and a list of an employer that's withheld, debarred or never filed", async () => {
    expect(await titles({})).toEqual(["Retail Associate", "Senior Engineering Manager (AI/ML)", "Software Engineer"]);
    const got = (await openJobs(f({}), TODAY))!;
    expect(got).toMatchObject({ employers: 1, bySays: { yes: 1, no: 1, unsaid: 1 }, read: { from: TODAY, to: TODAY } });
    expect(JSON.stringify(got)).not.toMatch(/quiet|employer 4|barred/i);
  });

  it("filters by title, place and what the posting says", async () => {
    expect(await titles({ title: "engineers" })).toEqual(["Senior Engineering Manager (AI/ML)", "Software Engineer"]);
    expect(await titles({ title: "manager senior" })).toEqual(["Senior Engineering Manager (AI/ML)"]);
    // A word inside another word isn't that word: "AI" isn't in Retail.
    expect(await titles({ title: "ML AI" })).toEqual(["Senior Engineering Manager (AI/ML)"]);
    expect(await titles({ title: "100%" })).toEqual([]);
    expect(await titles({ state: "ca" })).toEqual(["Software Engineer"]);
    expect(await titles({ state: "remote" })).toEqual(["Senior Engineering Manager (AI/ML)"]);
    expect(await titles({ state: "unclear" })).toEqual(["Retail Associate"]);
    expect(await titles({ says: "yes" })).toEqual(["Software Engineer"]);
    expect(await titles({ says: "unsaid" })).toEqual(["Retail Associate"]);
  });

  it("shows nothing once every list is older than three days", async () => {
    expect(await openJobs(f({}), "2026-12-30")).toMatchObject({ jobs: [], total: 0, read: null });
  });
});
