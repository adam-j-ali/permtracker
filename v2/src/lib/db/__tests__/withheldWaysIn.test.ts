import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it, vi } from "vitest";

import { makeIndex, makeSortIndexes, type Row } from "@/lib/search/__tests__/fixture";
import { makeRecords } from "@/lib/search/__tests__/recordsFixture";

/**
 * A withheld employer or law firm, asked for by its name or part of it, is in no answer of any way into the names:
 * neither the name, nor its neutral label, nor its page. A case found another way (by its job title) is still shown,
 * masked. A look-alike that isn't withheld is the control, so an empty answer can't pass for a search that works.
 *
 * Every name here is made up. The real client and masker run, over SQLite in place of the database server.
 */

// Read when the privacy module loads, so set before anything imports it.
process.env.DATABASE_URL = "libsql://test";
process.env.SEARCH_API = "on";
process.env.DATABASE_AUTH_TOKEN = "t";
process.env.WITHHELD_EMPLOYERS = "marlow-finch-foods|Marlow & Finch Foods|Employer||1||";
process.env.WITHHELD_FIRMS = "quill-harbor-law|Quill & Harbor Law|Law firm||2||";

vi.mock("server-only", () => ({}));

const db = vi.hoisted(() => ({ current: null as null | import("node:sqlite").DatabaseSync }));
vi.mock("@libsql/client/http", () => ({
  createClient: () => ({
    execute: async (q: string | { sql: string; args?: unknown[] }) => {
      const { sql, args = [] } = typeof q === "string" ? { sql: q } : q;
      const rows = db.current!.prepare(sql).all(...(args as never[])) as Record<string, unknown>[];
      return { columns: Object.keys(rows[0] ?? {}), rows, rowsAffected: 0 };
    },
  }),
}));
// The keyed doors of /v1 are passed through: what they let in is tested on its own.
vi.mock("@/lib/api/route", () => ({
  apiGet: (run: (ctx: { url: URL }, params: unknown) => Promise<unknown>) => async (req: Request) =>
    Response.json(await run({ url: new URL(req.url) }, {})),
}));
vi.mock("@/lib/api/keyless", () => ({
  keylessGet:
    (_name: string, parse: (url: URL) => { value?: string }, run: (value: string) => Promise<unknown>) =>
    async (req: Request) =>
      Response.json(await run(parse(new URL(req.url)).value!)),
  keylessOptions: () => new Response(null),
}));

const sql = new DatabaseSync(":memory:");
db.current = sql;
makeRecords(sql);
const entity = (kind: string, slug: string, name: string, rank: number) =>
  sql
    .prepare("INSERT INTO perm_entities (kind, slug, name, rank, total, certified, denied, recent_12m) VALUES (?,?,?,?,9,8,0,1)")
    .run(kind, slug, name, rank);
entity("employer", "marlow-finch-foods", "Marlow & Finch Foods", 100);
entity("employer", "marlow-finch-foods-guild", "Marlow & Finch Foods Guild", 101);
entity("attorney", "quill-harbor-law", "Quill & Harbor Law", 100);
entity("attorney", "quill-harbor-lawyers-guild", "Quill & Harbor Lawyers Guild", 101);
sql.exec(`
  CREATE TABLE perm_live_recent (case_number TEXT, filing_date TEXT, status TEXT, is_final INTEGER, employer_name TEXT,
    employer_slug TEXT, job_title TEXT, decided_seen TEXT);
  CREATE TABLE perm_entity_alias (kind TEXT, slug TEXT, target_slug TEXT);
  CREATE TABLE perm_live_only_index (slug TEXT, name TEXT, cases INTEGER, rank INTEGER);
  INSERT INTO perm_live_recent VALUES ('G-100-26001-000001','2026-05-01','ANALYST REVIEW',0,'Marlow & Finch Foods','marlow-finch-foods','Food Scientist',NULL);
  INSERT INTO perm_live_recent VALUES ('G-100-26001-000002','2026-05-02','ANALYST REVIEW',0,'Marlow & Finch Foods Guild','marlow-finch-foods-guild','Food Scientist',NULL);
`);
const EXTRA: Row[] = [
  { program: "perm", case_number: "G-100-26300-000001", status_group: "approved", filed_on: "2026-05-01", employer: "Marlow & Finch Foods", employer_slug: "marlow-finch-foods", job_title: "Zymologist", sources: "file" },
];
makeIndex(sql, [{ table: "case_search", rows: EXTRA }]);
makeSortIndexes(sql, "case_search");
sql.exec("CREATE INDEX case_search_emp_filed ON case_search (employer_slug, filed_on) WHERE employer_slug IS NOT NULL");
sql.exec("CREATE TABLE ingest_runs (script TEXT, status TEXT, finished_at INTEGER)");

const u = (path: string, q: string) => new Request(`https://permtracker.app${path}?q=${encodeURIComponent(q)}`, { headers: { "x-real-ip": "203.0.113.9" } });
type Kind = "employer" | "attorney";

/** Each way a typed name reaches the records, answering as text with the echo of what was typed left out. */
const WAYS: Record<string, { kinds: Kind[]; ask: (kind: Kind, typed: string) => Promise<string> }> = {
  "the name search and its pickers (/api/perm-entities)": {
    kinds: ["employer", "attorney"],
    ask: async (kind, q) => {
      const { GET } = await import("@/app/api/perm-entities/[kind]/route");
      return (await GET(u(`/api/perm-entities/${kind}`, q), { params: Promise.resolve({ kind }) })).text();
    },
  },
  "/.well-known/search": {
    kinds: ["employer", "attorney"],
    ask: async (_kind, q) => {
      const { GET } = await import("@/app/.well-known/search/route");
      return (await (await GET(u("/.well-known/search", q))).text()).split("\n").filter((l) => !l.startsWith("# ")).join("\n");
    },
  },
  "/v1 employers and law firms": {
    kinds: ["employer", "attorney"],
    ask: async (kind, q) => {
      const route = kind === "employer" ? await import("@/app/v1/employers/route") : await import("@/app/v1/law-firms/route");
      const answer = await (await route.GET(u("/v1/x", q), {} as never)).json();
      return JSON.stringify(answer.data);
    },
  },
  "/v1 employer lookup": {
    kinds: ["employer"],
    ask: async (_kind, name) => {
      const { lookupEmployer, forgetLookupsForTests } = await import("@/lib/api/employerLookup");
      forgetLookupsForTests();
      const r = await lookupEmployer(name);
      return r.ok ? JSON.stringify([r.data.match, r.data.employer]) : r.message;
    },
  },
  "the MCP search tool": {
    kinds: ["employer", "attorney"],
    ask: async (kind, q) => {
      const { POST } = await import("@/app/mcp/route");
      const res = await POST(
        new Request("https://permtracker.app/mcp", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_perm_records", arguments: { kind: kind === "employer" ? "employer" : "law_firm", q } } }),
        }),
      );
      const line = (await res.text()).split("\n").find((l) => l.startsWith("data: "))!;
      const { result } = JSON.parse(line.slice(6)) as { result: { isError?: boolean; content: { text: string }[] } };
      expect(result.isError, result.content[0]!.text).toBeFalsy();
      return JSON.stringify(JSON.parse(result.content[0]!.text).data ?? result.content);
    },
  },
  "the assistant's searchSponsors": {
    kinds: ["employer", "attorney"],
    ask: async (kind, name) => {
      const { createTools } = await import("@/app/api/chat/create-tools");
      const tool = createTools("t").searchSponsors as unknown as { execute: (a: unknown) => Promise<{ data: unknown; error?: string }> };
      const r = await tool.execute({ kind: kind === "employer" ? "employer" : "law firm", name });
      expect(r.error).toBeUndefined();
      return JSON.stringify(r.data);
    },
  },
  exports: {
    kinds: ["employer", "attorney"],
    ask: async (kind, q) => {
      const { runExport } = await import("@/lib/api/exports");
      const { API_PLANS } = await import("@convex/lib/apiPlans");
      const r = await runExport(kind === "employer" ? "employers" : "law-firms", new URL(u("/v1/exports/x", q).url), API_PLANS.plus);
      if (!r.ok) throw new Error(r.message);
      return r.csv;
    },
  },
  "the homepage box (findNames)": {
    kinds: ["employer", "attorney"],
    ask: async (_kind, q) => JSON.stringify(await (await import("@/lib/db/findNames")).findNames(q)),
  },
  suggestions: {
    kinds: ["employer", "attorney"],
    ask: async (kind, q) => JSON.stringify(await (await import("@/lib/db/nameSuggest")).suggestNames(kind, q)),
  },
};

/** The withheld pair by kind: its whole name, its start, a part, no spaces, "and" for "&", and an accent. */
const TYPED: Record<Kind, string[]> = {
  employer: ["Marlow & Finch Foods", "marlow", "finch foods", "marlowfinch", "marlow and finch", "márlow"],
  attorney: ["Quill & Harbor Law", "quill", "harbor law", "quillharbor", "quill and harbor", "quíll"],
};
const CONTROL: Record<Kind, { typed: string; slug: string }> = {
  employer: { typed: "marlow", slug: "marlow-finch-foods-guild" },
  attorney: { typed: "quill", slug: "quill-harbor-lawyers-guild" },
};
/** The real page, the neutral page and the label; the control's longer slug and name are cut first. */
const GIVEN_AWAY = /marlow-finch-foods(?!-guild)|Marlow & Finch Foods(?! Guild)|quill-harbor-law(?!yers)|Quill & Harbor Law(?!yers)|employer-1\b|Employer 1\b|law-firm-2\b|Law firm 2\b/i;

afterAll(() => {
  sql.close();
  delete process.env.WITHHELD_EMPLOYERS;
  delete process.env.WITHHELD_FIRMS;
});

describe.each(Object.entries(WAYS))("%s", (_way, { kinds, ask }) => {
  const cases = kinds.flatMap((kind) => TYPED[kind].map((typed) => [kind, typed] as const));

  it.each(cases)("gives no withheld %s away for %s", async (kind, typed) => {
    expect(await ask(kind, typed)).not.toMatch(GIVEN_AWAY);
  });

  it.each(kinds)("still finds a look-alike %s (control)", async (kind) => {
    // The lookup names one employer and suggestions are fuzzy, so each is asked by the look-alike's own words.
    const typed = _way === "/v1 employer lookup" ? "Marlow & Finch Foods Guild" : CONTROL[kind].typed;
    expect(await ask(kind, typed)).toContain(CONTROL[kind].slug);
  });
});

describe("a case found by its job title", () => {
  it("is shown in the filing list, its employer masked", async () => {
    const { listLiveCases } = await import("../liveCases");
    const { rows } = await listLiveCases({ kind: "pending", q: "scientist" });
    expect(rows.map((r) => r.employerName).sort()).toEqual(["Employer 1", "Marlow & Finch Foods Guild"]);
  });

  // The master search's word search reads names too, so there the row is left out whole, never named.
  it("is left out of the master search, which names nothing of it", async () => {
    const { GET } = await import("@/app/api/search/route");
    const res = await GET(u("/api/search", "zymologist"));
    expect(res.status).toBe(200);
    expect(await res.text()).not.toMatch(GIVEN_AWAY);
  });
});

describe("a list sorted by name", () => {
  it("places a withheld employer's row by its label", async () => {
    const { GET } = await import("@/app/api/perm-entities/[kind]/route");
    const res = await GET(new Request("https://permtracker.app/api/perm-entities/employer?sort=name&dir=asc&limit=100", { headers: { "x-real-ip": "203.0.113.9" } }), { params: Promise.resolve({ kind: "employer" }) });
    const text = await res.text();
    expect(text).not.toMatch(/Marlow & Finch Foods(?! Guild)/);
    const at = (name: string) => text.indexOf(name);
    expect(at("Employer 1")).toBeGreaterThan(-1);
    expect(at("Employer 1")).toBeLessThan(at("Marlow & Finch Foods Guild"));
  });
});
