import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { openJobsSql, parseOpenJobs, placeLinks, placeNote, type OpenJobsFilters } from "@/lib/openJobs";
import { jobPlaces, shortPlace, type JobPlace } from "@convex/lib/jobMatch";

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
const job = (title: string, o: { board?: string; place?: string; posted?: string; states?: string; us?: number | null; sponsor?: string | null; open?: number; read?: string } = {}) =>
  db.prepare("INSERT INTO job_openings (system, board, job_id, title, place, states, us, posted, url, sponsor, open, first_day, read_day, read_at) VALUES ('lever', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-12-01', ?, 1)")
    .run(`${o.board ?? "acme"}-jobs`, String(++id), title, o.place ?? "x", o.states ?? ",CA,", o.us === undefined ? 1 : o.us, o.posted ?? "2026-12-01", `https://jobs.example/${id}`, o.sponsor ?? null, o.open ?? 1, o.read ?? TODAY);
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
      expect(plan(q.counts, q.countArgs)).toEqual(["SCAN o USING COVERING INDEX job_openings_open"]);
      expect(plan(q.page, q.pageArgs)).toEqual([
        "SCAN o USING COVERING INDEX job_openings_open",
        "SEARCH o USING INDEX sqlite_autoindex_job_openings_1 (system=? AND board=? AND job_id=?)",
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
    expect(got).toMatchObject({ employers: 1, bySays: { yes: 1, no: 1, unsaid: 1 }, read: TODAY });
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

  it("makes one job of a posting in several places, with each place's own link, and counts it once", async () => {
    db.exec("SAVEPOINT several");
    job("Field Technician", { place: "Reno, NV", states: ",NV,", sponsor: "yes" });
    job("Field Technician", { place: "Albany, NY", states: ",NY,", sponsor: "yes" });
    // Another day's posting, and one that says something else about sponsorship, are other jobs.
    job("Field Technician", { place: "Buffalo, NY", states: ",NY,", sponsor: "yes", posted: "2026-12-05" });
    job("Field Technician", { place: "Fresno, CA", sponsor: "no" });
    const read = async (params: Record<string, string>) => (await openJobs(f({ title: "technician", ...params }), TODAY))!;
    const places = (got: Awaited<ReturnType<typeof read>>) => got.jobs.map((j) => j.places.map((p) => p.place));
    const all = await read({});
    db.exec("ROLLBACK TO several");
    expect(places(all)).toEqual([["Buffalo, NY"], ["Fresno, CA"], ["Albany, NY", "Reno, NV"]]);
    expect(all).toMatchObject({ total: 3, employers: 1, bySays: { yes: 2, no: 1, unsaid: 0 } });
    expect(new Set(all.jobs.flatMap((j) => j.places.map((p) => p.url))).size).toBe(4);
  });

  it("names only the places a picked state keeps, and turns the pages by whole jobs", async () => {
    db.exec("SAVEPOINT several");
    for (const [place, states] of [["Reno, NV", ",NV,"], ["Albany, NY", ",NY,"], ["Utica, NY", ",NY,"]] as const) job("Field Technician", { place, states });
    for (let i = 10; i < 40; i++) job(`Technician ${i}`, { posted: "2026-11-30" });
    const read = async (params: Record<string, string>) => (await openJobs(f({ title: "technician", ...params }), TODAY))!;
    const [ny, first, second] = [await read({ state: "NY" }), await read({ per: "10" }), await read({ per: "10", page: "2" })];
    db.exec("ROLLBACK TO several");
    expect(ny.jobs.map((j) => j.places.map((p) => p.place))).toEqual([["Albany, NY", "Utica, NY"]]);
    expect(first.total).toBe(31);
    expect(first.jobs.map((j) => j.title)).toEqual(["Field Technician", ...Array.from({ length: 9 }, (_, i) => `Technician ${10 + i}`)]);
    expect(second.jobs[0]!.title).toBe("Technician 19");
  });

  it("prints a place by its short name, and leaves one abroad, or one that is only the country, as it was", () => {
    const short: [string, string][] = [
      ["Chicago, IL 60607, United States", "Chicago, IL"],
      ["Cupertino, CA 95125", "Cupertino, CA"],
      ["Sunnyvale, CA, US", "Sunnyvale, CA"],
      ["Reston,Virginia,United States", "Reston, Virginia"],
      ["Tampa, Florida, United States; Tampa, Florida; Boston, MA;", "Tampa, Florida; Boston, MA"],
      ["New York, New York, United States, Stamford, Connecticut, United States", "New York, New York, Stamford, Connecticut"],
      ["Austin, TX, United States; Toronto, Ontario, Canada; Denver, CO, United States (hybrid)", "Austin, TX; Toronto, Ontario, Canada; Denver, CO (hybrid)"],
    ];
    expect(short.map(([printed]) => shortPlace(printed))).toEqual(short.map(([, name]) => name));
    const whole = ["United States", "USA", "Remote, United States", "Remote - US", "Remote, US (Remote)", "Southeast - United States", "Toulouse, 31", "Monterrey, NL 64640, Mexico", "Leusden, UT 3833LB, Netherlands", "Tbilisi, Georgia"];
    expect(whole.map(shortPlace)).toEqual(whole);
  });

  it("keeps a link for each posting whose place becomes the same", () => {
    const row = (place: string, url: string) => ({ place, url, states: ",IL,", us: 1 });
    const places = jobPlaces(JSON.stringify([row("Chicago, IL 60607, United States", "https://jobs.example/2"), row("Chicago, IL", "https://jobs.example/1"), { ...row("", "https://jobs.example/3"), place: null }]));
    expect(placeLinks(places)).toEqual([
      { name: "Place not given", url: "https://jobs.example/3" },
      { name: "Chicago, IL", url: "https://jobs.example/1" },
      { name: "Chicago, IL, posting 2", url: "https://jobs.example/2" },
    ]);
  });

  it("tells two postings in one place apart, and says when a place doesn't settle its state", () => {
    const at = (place: string | null, more: Partial<JobPlace> = {}): JobPlace => ({ place, url: `https://jobs.example/${place}`, states: ",TX,", us: 1, ...more });
    expect(placeLinks([at("Austin, TX"), at("Austin, TX"), at(null, { states: "", us: null })]).map((l) => l.name)).toEqual(["Austin, TX", "Austin, TX, posting 2", "State and country not clear"]);
    expect([placeNote(at("Austin, TX")), placeNote(at("Remote", { states: ",remote," })), placeNote(at("Springfield", { states: "" }))]).toEqual([null, null, "State not clear"]);
  });

  it("shows nothing once every list is older than three days", async () => {
    expect(await openJobs(f({}), "2026-12-30")).toMatchObject({ jobs: [], total: 0, read: null });
  });
});
