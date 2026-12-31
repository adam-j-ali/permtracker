import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import { makeMasker, neutralPath, parseWithheldEnv, shownLabel } from "@/lib/privacy/withheld";

// Every name here is made up. The real lists are server settings and build
// secrets; this public repository must never hold a name a request took down.
// The masking rule itself is tested in convex/lib/withheldNames.test.ts; its
// path through the read layer in src/lib/db/__tests__/clientWithheld.test.ts.
const ROOT = path.resolve(__dirname, "../../../..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

describe("the setting's format", () => {
  it("reads the shared fixture exactly as the Python tool does", () => {
    const fx = JSON.parse(read("scripts/fixtures/withheld_format.json")) as {
      settings: Record<string, string>;
      entries: unknown[];
    };
    const got = parseWithheldEnv(fx.settings).map((e) => ({
      kind: e.kind,
      slug: e.slug,
      name: e.name,
      label: e.label,
      cases: e.cases,
      number: e.number,
      slugs: e.slugs,
      names: e.names,
      shown: shownLabel(e),
      neutralPath: neutralPath(e),
    }));
    expect(got).toEqual(fx.entries);
  });

  it("keeps a further spelling as printed, its spacing too, since the search compares it whole", () => {
    const fx = JSON.parse(read("scripts/fixtures/withheld_spellings.json")) as { refreshed: Record<string, string> };
    const firm = parseWithheldEnv(fx.refreshed).find((e) => e.kind === "firm")!;
    expect(firm.names.filter((n) => n.includes("  "))).toHaveLength(1);
    // Capitals aside, one spelling is one: never listed twice.
    expect(new Set(firm.names.map((n) => n.toLowerCase())).size).toBe(firm.names.length);
  });
});

describe("the refresh's twin of the masker's rule (scripts/lib_withheld.py MaskRule)", () => {
  it("finds a name inside a longer school name, accents or not, as the refresh does", () => {
    const fx = JSON.parse(read("scripts/fixtures/withheld_spellings.json")) as {
      settings: Record<string, string>;
      embedded: { text: string; found: boolean; shown: string }[];
    };
    const masker = makeMasker(parseWithheldEnv(fx.settings));
    const label = shownLabel(masker.entries.find((e) => e.slug === "pellucid-orchard-farms-llc")!);
    const { ctx } = masker.prepare("SELECT campus FROM sevp_schools");
    for (const c of fx.embedded) {
      expect(masker.mask([{ campus: c.text }], ctx), c.text).toEqual([{ campus: c.shown.replace("@", label) }]);
      expect(masker.mask([{ campus: c.text }], ctx, { drop: true }), c.text).toHaveLength(c.found ? 0 : 1);
    }
  });

  it("masks exactly the printed names and slugs the shared fixture says the refresh takes", () => {
    const fx = JSON.parse(read("scripts/fixtures/withheld_spellings.json")) as {
      settings: Record<string, string>;
      cells: { kind: "firm" | "employer"; text: string; masked: boolean }[];
    };
    const m = makeMasker(parseWithheldEnv(fx.settings));
    // The master search's own columns, as its read masks them.
    const { ctx } = m.prepare("SELECT employer, employer_slug, firm, firm_slug FROM case_search", []);
    const got = fx.cells.map((c) => {
      const col = c.kind === "firm" ? "firm" : "employer";
      const [row] = m.mask([{ [col]: c.text }], ctx);
      return { ...c, masked: row![col] !== c.text };
    });
    expect(got).toEqual(fx.cells);
  });
});

describe("a slug that carries a trade name", () => {
  const m = makeMasker(parseWithheldEnv({ WITHHELD_EMPLOYERS: "pellucid-orchard-farms-llc|Pellucid Orchard Farms LLC|Employer||1||" }));

  it.each(["sunny-fruit-dba-pellucid-orchard-farms", "pellucid-orchard-farms-dba-sunny-fruit"])(
    "drops the row of a page asked by %s",
    (slug) => {
      const { ctx } = m.prepare("SELECT slug, name, total FROM perm_entities WHERE kind = 'employer' AND slug = ?", [slug]);
      expect(m.mask([{ slug, name: "Sunny Fruit", total: 3 }], ctx)).toEqual([]);
    },
  );
});

describe("the wiring", () => {
  it("masks every read where it passes: the database and Convex's copy of it", () => {
    const client = read("src/lib/db/client.ts");
    expect(client).toMatch(/const prepared = prepareStatement\(sql, args\);/);
    // Both ways a read can go (the file itself, or sqld) run the rewritten statement, never the caller's.
    expect(client).toMatch(/await localRows\(home, prepared\.sql, prepared\.args(, opts\.deadlineMs)?\)/);
    expect(client).toMatch(/await httpRows\(home, prepared\.sql, prepared\.args, sql\)/);
    // forSqld only puts a development server's comment in front (clientDevTag.test.ts); the statement is the same one.
    expect(client).toMatch(/db\.execute\(\{ sql: forSqld\(sql\), args: args as never\[\] \}\)/);
    expect(client).toMatch(/return process\.env\.NODE_ENV === "development" \? DEV_STATEMENT_TAG \+ sql : sql;/);
    expect(client).toMatch(/maskRowsIndexed\(out, prepared\.ctx, mask\)/);
    const mirror = read("convex/lib/publicMirror.ts");
    expect(mirror).toMatch(/const masker = maskerForEnv\(process\.env\);/);
    expect(mirror).toMatch(/out\.push\(ctx \? masker\.mask\(read, ctx\) : read\);/);
  });

  it("masks DOL's live answers and never records a withheld one", () => {
    const discovery = read("src/lib/db/caseDiscovery.ts");
    expect(discovery).toMatch(/employerName: shownName\(employerName, caseNumber\)/);
    expect(discovery).toMatch(/withheld: shownName\(employerName, caseNumber\) !== employerName/);
    expect(discovery.match(/if \(!rec\.withheld\) try \{\s+await exec\(\s+`INSERT/g)?.length).toBe(2);
    const flag = read("src/lib/db/flagCases.ts");
    expect(flag).toMatch(/if \(!rec\.withheld\) try \{\s+await exec\(\s+`INSERT/);
  });

  it("drops a withheld entity from every navigation list", () => {
    const drop = /\{ withheld: "drop" \}/;
    const publicData = read("src/lib/db/publicData.ts");
    for (const fn of ["getEntitySlugWindow", "getLiveOnlySlugWindow"]) {
      const body = publicData.slice(publicData.indexOf(`export async function ${fn}`));
      expect(body.slice(0, body.indexOf("\n}\n")), fn).toMatch(drop);
    }
    expect(read("src/lib/db/otherEmployers.ts")).toMatch(drop);
    expect(read("src/lib/db/entityBrowse.ts")).toMatch(drop);
    expect(read("src/lib/db/nameSuggest.ts")).toMatch(drop);
    expect(read("src/lib/db/entityDetail.ts")).toMatch(drop);
  });

  it("keeps a neutral page out of the index and its name blocks off it", () => {
    expect(read("src/lib/entityPage.ts")).toMatch(/const hidden = noindex \|\| isNeutralPath\(path\);/);
    const firm = read("src/app/(site)/(public)/perm-attorneys/[slug]/page.tsx");
    expect(firm).toMatch(/const neutral = neutralPageEntry\(KIND, canonicalSlug\) !== null;/);
    expect(firm).toMatch(/\{neutral \? null : \(\s+<Chapter id="firm"/);
    expect(firm).toMatch(/\{neutral \? null : \(\s+<NameSpellings/);
    const employer = read("src/app/(site)/(public)/perm-employers/[slug]/page.tsx");
    expect(employer).toMatch(/\{neutral \? null : \(\s+<NameSpellings/);
    expect(employer).toMatch(/return neutralPageEntry\(KIND, slug\) \? undefined : caseSearchHref/);
  });

  it("lists no seasonal openings on a neutral page, whose links go to DOL's own job pages", async () => {
    vi.resetModules();
    vi.stubEnv("WITHHELD_EMPLOYERS", "acme-widgets|Acme Widgets Inc|Employer||4||ACME WIDGET CO");
    vi.doMock("@/lib/db/seasonalOpenings", () => ({ seasonalOpenings: async () => [{ caseNumber: "H-300-26001-000001" }] }));
    try {
      const { SeasonalOpenings } = await import("@/components/entities/SeasonalOpenings");
      const match = { where: "employer_slug = ?", args: ["x"] };
      expect(await SeasonalOpenings({ slug: "other-co", match, readOn: null })).not.toBeNull();
      expect(await SeasonalOpenings({ slug: "employer-4", match, readOn: null })).toBeNull();
    } finally {
      vi.doUnmock("@/lib/db/seasonalOpenings");
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it("refuses a search by a withheld name, and a claim of a withheld firm", () => {
    expect(read("src/lib/db/nameSuggest.ts").match(/if \(isWithheldQuery\(kind, q\)\) return \[\];/g)?.length).toBe(2);
    expect(read("src/lib/caseSearchRequest.ts")).toMatch(/if \(firmText && !firm\) return \{ kind: "noMatch"/);
    expect(read("src/app/api/decided-cases/route.ts")).toMatch(/isWithheldQuery\("attorney", narrow\.attorney\)/);
    // The master search's lists of employers and law firms: a withheld name asked is read as a name nobody has, so it
    // answers as an unknown one, and a withheld entity's row is never listed (the read drops it).
    const records = read("src/lib/db/records.ts");
    expect(records.match(/const \{ ask, text \} = asNobody\(set, typed, typedText\);/g)?.length).toBe(3);
    // A whole value typed in quotes is read without them first, or a withheld name in quotes would get through.
    expect(records).toMatch(/isWithheldQuery\(kind, unquoted\(v\) \?\? v\) \? nobody\(v\) : v/);
    expect(records).toMatch(/heldReader\(\{[^}]*withheld: "drop" \}\)/);
    // Words that match a withheld entity without naming it whole: its rows are left out of every statement the view
    // runs (rows, totals, groups, the file), from the same settings the masker reads, and a firm's employers one by one.
    // A list of employers or law firms (a set with a family) reads through the reader that drops them; figures that
    // name no one read through the usual masking.
    expect(records).toMatch(/readRecordPage\(ask, text, page, per, readerOf\(set\), newest, HIDDEN\)/);
    expect(records).toMatch(/const readerOf = \(set: RecordSet\) => \(set\.family \? answers\.read : figures\.read\);/);
    expect(records).toMatch(/const entries = parseWithheldEnv\(process\.env\)\.filter\(\(e\) => e\.kind === kind\);/);
    const engine = read("src/lib/search/records.ts");
    expect(engine).toMatch(
      /if \(set\.family\) \{\s+const ownKind = [^\n]+\n\s+const own = notHidden\(set\.link\?\.slug \?\? null, fieldOf\(set, set\.title\)!\.sql, hidden\[ownKind\], args/,
    );
    expect(engine).toMatch(/const hide = f\.names \? notHidden\(slug, name, hidden\[f\.names\], args\) : null;/);
    expect(engine).toMatch(/const plan = planRecords\(ask, text, page, per, newest, hidden\);/);
    expect(read("src/lib/db/heldRows.ts")).toMatch(/rows\(sql, args, withheld \? \{ deadlineMs, withheld \} : \{ deadlineMs \}\)/);
    const claims = read("convex/firmClaims.ts");
    expect(claims.match(/maskerForEnv\(process\.env\)\.withheldBySlug\("firm", (args\.)?slug\)/g)?.length).toBe(2);
  });

  it("reaches the build, the page checks and the purge, which read the same database", () => {
    const deploy = read("../.github/workflows/oracle-deploy.yml");
    expect(deploy.match(/WITHHELD_EMPLOYERS: \$\{\{ secrets\.WITHHELD_EMPLOYERS \}\}/g)?.length).toBe(3);
    expect(deploy.match(/WITHHELD_FIRMS: \$\{\{ secrets\.WITHHELD_FIRMS \}\}/g)?.length).toBe(3);
  });
});
