import { describe, expect, it, vi } from "vitest";

import {
  makeMasker,
  nameKey,
  neutralPath,
  neutralSlug,
  parseWithheld,
  parseWithheldEnv,
  shownLabel,
  WITHHELD_ENV,
  type WithheldEntry,
} from "./withheldNames";

// Every name here is made up. The real lists are server settings and build
// secrets; this public repository must never hold a name a request took down.
const FIRM_RAW =
  "example-law-group-pllc|Example Law Group, PLLC|Law firm||3|example-law-group-pllc-2,exampel-law-group|EXAMPLE LAW GROUP PLLC^Exampel Law Group";
const EMPLOYER_RAW =
  "jane-q-example|Jane Q Example|Private household employer|G-100-25001-000001,P-100-25001-000009|1||";
const LEGACY_RAW = "acme-x-holdings|Acme X Holdings|Employer|G-100-25001-000077";

const entries: WithheldEntry[] = [
  ...parseWithheld(EMPLOYER_RAW, "employer"),
  ...parseWithheld(LEGACY_RAW, "employer"),
  ...parseWithheld(FIRM_RAW, "firm"),
];
const m = makeMasker(entries);
const FIRM = entries.find((e) => e.kind === "firm")!;
const JANE = entries.find((e) => e.slug === "jane-q-example")!;
const LEGACY = entries.find((e) => e.slug === "acme-x-holdings")!;

/** Prepare and mask in one step, the way rows() does. */
function read<T>(sql: string, args: unknown[], rows: T[], opts?: { drop?: boolean }) {
  const p = m.prepare(sql, args);
  return { prepared: p, rows: m.mask(rows, p.ctx, opts) };
}

describe("the setting's format", () => {
  it("parses the old four fields and the new seven", () => {
    expect(JANE).toMatchObject({
      kind: "employer",
      slug: "jane-q-example",
      name: "Jane Q Example",
      label: "Private household employer",
      cases: ["G-100-25001-000001", "P-100-25001-000009"],
      number: 1,
      slugs: ["jane-q-example"],
    });
    expect(LEGACY).toMatchObject({ number: null, cases: ["G-100-25001-000077"], slugs: ["acme-x-holdings"] });
    expect(FIRM).toMatchObject({
      kind: "firm",
      number: 3,
      slugs: ["example-law-group-pllc", "example-law-group-pllc-2", "exampel-law-group"],
      names: ["Example Law Group, PLLC", "EXAMPLE LAW GROUP PLLC", "Exampel Law Group"],
    });
  });

  it("skips a malformed entry and an unset setting", () => {
    expect(parseWithheld(undefined)).toEqual([]);
    expect(parseWithheld("only-a-slug")).toEqual([]);
    expect(parseWithheld("a||b")).toEqual([]);
    expect(parseWithheld("a|A|Employer||zero")[0]?.number).toBeNull();
  });

  it("reads each kind from its own setting", () => {
    const both = parseWithheldEnv({ [WITHHELD_ENV.employer]: EMPLOYER_RAW, [WITHHELD_ENV.firm]: FIRM_RAW });
    expect(both.map((e) => e.kind)).toEqual(["employer", "firm"]);
    expect(WITHHELD_ENV).toEqual({ employer: "WITHHELD_EMPLOYERS", firm: "WITHHELD_FIRMS" });
  });
});

describe("labels and neutral pages", () => {
  it("numbers each entry site-wide, from the number stored in it", () => {
    expect(shownLabel(FIRM)).toBe("Law firm 3");
    expect(neutralSlug(FIRM)).toBe("law-firm-3");
    expect(neutralPath(FIRM)).toBe("/perm-attorneys/law-firm-3");
    expect(shownLabel(JANE)).toBe("Private household employer 1");
    expect(neutralPath(JANE)).toBe("/perm-employers/private-household-employer-1");
    expect(shownLabel({ label: "A law firm", number: 7 })).toBe("Law firm 7");
  });

  it("gives an entry without a number its plain label and no page", () => {
    expect(shownLabel(LEGACY)).toBe("Employer");
    expect(neutralSlug(LEGACY)).toBeNull();
  });
});

describe("nameKey", () => {
  it("reads one firm under its printed spellings", () => {
    const k = nameKey("Example Law Group, PLLC");
    expect(k).toBe("example law group");
    expect(nameKey("EXAMPLE LAW GROUP P.L.L.C.")).toBe(k);
    expect(nameKey("example-law-group-pllc")).toBe(k);
    expect(nameKey("The Example Law Group LLC")).toBe(k);
    expect(nameKey("Smith & Jones")).toBe("smith and jones");
  });
});

describe("a read asked by the real name or slug", () => {
  const firmRow = { slug: "example-law-group-pllc", name: "Example Law Group, PLLC", rank: 40, total: 120 };

  it("drops the entity's own row, so the old URL answers 404", () => {
    const { rows, prepared } = read(
      "SELECT slug, name, rank, total FROM perm_entities WHERE kind = ? AND slug = ?",
      ["attorney", "example-law-group-pllc"],
      [firmRow],
    );
    expect(rows).toEqual([]);
    expect([...prepared.ctx.byReal]).toEqual([FIRM]);
  });

  it("drops it by any of its slugs and spellings, and by a search's words", () => {
    for (const slug of ["example-law-group-pllc-2", "exampel-law-group", "EXAMPLE-LAW-GROUP-PLLC"]) {
      expect(read("SELECT slug, name FROM perm_entities WHERE kind = ? AND slug = ?", ["attorney", slug], [firmRow]).rows).toEqual([]);
    }
    const cases = [{ case_number: "G-100-24001-000001", attorney_name: "Example Law Group PLLC", attorney_slug: "example-law-group-pllc" }];
    expect(read("SELECT * FROM perm_cases WHERE attorney_slug = ?", ["example-law-group-pllc"], cases).rows).toEqual([]);
    expect(read("SELECT * FROM perm_cases WHERE attorney_name LIKE ?", ["%Example Law Group, P.L.L.C.%"], cases).rows).toEqual([]);
  });

  it("drops an alias that would redirect the old name, even one the list doesn't hold", () => {
    const alias = [{ target_slug: "example-law-group-pllc" }];
    expect(read("SELECT target_slug FROM perm_entity_alias WHERE kind = ? AND slug = ?", ["attorney", "a-brand-new-spelling"], alias).rows).toEqual([]);
    expect(read("SELECT page_slug, page_kind FROM employer_page_map WHERE source_slug = ?", ["jane-q-example-2"], [{ page_slug: "jane-q-example", page_kind: "perm" }]).rows).toEqual([]);
  });

  it("never takes a case number for the name: a lookup by number keeps the case", () => {
    const row = { case_number: "G-100-25001-000001", employer_name: "JANE Q EXAMPLE", employer_slug: "jane-q-example", status: "Certified" };
    const { rows, prepared } = read("SELECT * FROM perm_cases WHERE case_number = ?", ["G-100-25001-000001"], [row]);
    expect(prepared.ctx.byReal.size).toBe(0);
    expect(rows).toEqual([{ ...row, employer_name: "Private household employer 1", employer_slug: "private-household-employer-1" }]);
  });
});

describe("a read asked by the neutral slug", () => {
  it("is rewritten to the real page slug, and the row comes back masked", () => {
    const { prepared, rows } = read(
      "SELECT slug, name, rank FROM perm_entities WHERE kind = ? AND slug = ?",
      ["attorney", "law-firm-3"],
      [{ slug: "example-law-group-pllc", name: "Example Law Group, PLLC", rank: 40 }],
    );
    expect(prepared.args).toEqual(["attorney", "example-law-group-pllc"]);
    expect([...prepared.ctx.byNeutral]).toEqual([FIRM]);
    expect(rows).toEqual([{ slug: "law-firm-3", name: "Law firm 3", rank: 40 }]);
  });

  it("widens an IN list to every slug the entity is known by", () => {
    const p = m.prepare("SELECT * FROM lca_cases WHERE attorney_slug IN (?, ?) AND x = ?", ["law-firm-3", "other-firm", 1]);
    expect(p.sql).toBe("SELECT * FROM lca_cases WHERE attorney_slug IN (?, ?, ?, ?) AND x = ?");
    expect(p.args).toEqual(["example-law-group-pllc", "example-law-group-pllc-2", "exampel-law-group", "other-firm", 1]);
  });

  it("widens a list of many neutral copies once, so a page map can't multiply it", () => {
    const p = m.prepare("SELECT * FROM pwd_cases WHERE x = ? AND attorney_slug IN (?,?,?) ORDER BY y", [7, "law-firm-3", "law-firm-3", "law-firm-3"]);
    expect(p.sql).toBe("SELECT * FROM pwd_cases WHERE x = ? AND attorney_slug IN (?, ?, ?) ORDER BY y");
    expect(p.args).toEqual([7, "example-law-group-pllc", "example-law-group-pllc-2", "exampel-law-group"]);
  });

  it("keeps a page-map row the neutral page asked for", () => {
    const { rows } = read(
      "SELECT source_slug FROM firm_page_map WHERE page_slug = ?",
      ["law-firm-3"],
      [{ source_slug: "exampel-law-group" }, { source_slug: "example-law-group-pllc" }],
    );
    expect(rows).toEqual([{ source_slug: "law-firm-3" }, { source_slug: "law-firm-3" }]);
  });

  it("leaves a range on a neutral slug alone, so its other bound can't make a nonsense range", () => {
    const p = m.prepare("SELECT * FROM perm_cases WHERE attorney_slug >= ? AND attorney_slug < ?", ["law-firm-3", "law-firm-4"]);
    expect(p.args).toEqual(["law-firm-3", "law-firm-4"]);
    expect(p.ctx.byNeutral.size).toBe(0);
    const like = m.prepare("SELECT * FROM perm_cases WHERE attorney_slug LIKE ?", ["law-firm-3"]);
    expect(like.args).toEqual(["law-firm-3"]);
  });

  it("is kind-aware: a firm's neutral slug doesn't open an employer page", () => {
    const p = m.prepare("SELECT slug, name FROM perm_entities WHERE kind = ? AND slug = ?", ["employer", "law-firm-3"]);
    expect(p.args).toEqual(["employer", "law-firm-3"]);
    expect(m.prepare("SELECT * FROM perm_cases WHERE employer_slug = ?", ["law-firm-3"]).args).toEqual(["law-firm-3"]);
  });

  it("ignores a string literal that looks like a placeholder", () => {
    const p = m.prepare("SELECT '?' AS q, slug FROM perm_entities WHERE kind = 'attorney' AND slug = ?", ["law-firm-3"]);
    expect(p.args).toEqual(["example-law-group-pllc"]);
  });
});

describe("every other row that names it", () => {
  it("keeps the row and its numbers, with the label and the neutral slug in the name's place", () => {
    const ranking = [
      { slug: "big-firm-llp", name: "Big Firm LLP", rank: 39, total: 130 },
      { slug: "example-law-group-pllc", name: "Example Law Group, PLLC", rank: 40, total: 120 },
    ];
    const { rows } = read("SELECT slug, name, rank, total FROM perm_entities WHERE kind = ? AND rank BETWEEN ? AND ?", ["attorney", 1, 100], ranking);
    expect(rows).toEqual([ranking[0], { slug: "law-firm-3", name: "Law firm 3", rank: 40, total: 120 }]);
    expect(rows[0]).toBe(ranking[0]);
  });

  it("masks a firm on an employer page's cases and facets", () => {
    const cases = [
      { case_number: "G-100-24001-000002", employer_name: "Acme Corp", employer_slug: "acme-corp", attorney_name: "EXAMPLE LAW GROUP PLLC", attorney_slug: "example-law-group-pllc", wage: 90000 },
    ];
    expect(read("SELECT * FROM perm_cases WHERE employer_slug = ?", ["acme-corp"], cases).rows).toEqual([
      { ...cases[0], attorney_name: "Law firm 3", attorney_slug: "law-firm-3" },
    ]);
    const facets = [
      { facet: "attorney", key: "exampel-law-group", label: "Exampel Law Group", n: 12 },
      { facet: "occupation", key: "example-law-group-pllc", label: "Example Law Group, PLLC", n: 3 },
    ];
    const got = read(
      "SELECT f.facet, f.key, f.label, f.n FROM perm_entity_facets f WHERE f.kind = ? AND f.slug = ?",
      ["employer", "acme-corp"],
      facets,
    ).rows;
    expect(got[0]).toEqual({ facet: "attorney", key: "law-firm-3", label: "Law firm 3", n: 12 });
    expect(got[1]).toBe(facets[1]);
  });

  it("is kind-aware: a firm's slug never drops or masks an employer row with the same slug", () => {
    const asEmployer = { slug: "example-law-group-pllc", name: "Example Law Group, PLLC", rank: 9000 };
    const { rows } = read("SELECT slug, name, rank FROM perm_entities WHERE kind = ? AND slug = ?", ["employer", "example-law-group-pllc"], [asEmployer]);
    expect(rows).toEqual([asEmployer]);
    const caseRow = { case_number: "G-100-24001-000003", employer_name: "Example Law Group, PLLC", employer_slug: "example-law-group-pllc", attorney_name: "Big Firm LLP" };
    expect(read("SELECT * FROM perm_cases WHERE employer_slug = ?", ["example-law-group-pllc"], [caseRow]).rows).toEqual([caseRow]);
  });

  it("masks an employer's case by its number whatever spelling a later file printed", () => {
    const row = { case_number: "P-100-25001-000009", employer_name: "J. EXAMPLE", employer_slug: "j-example", job_title: "Nanny" };
    expect(read("SELECT * FROM pwd_cases WHERE x = ?", [1], [row]).rows).toEqual([
      { ...row, employer_name: "Private household employer 1", employer_slug: "private-household-employer-1" },
    ]);
  });

  it("masks every employer name on a record its employer slug ties to the entity, whatever the record printed", () => {
    // A Wage and Hour or OSHA record joined to the page prints DOL's own spelling: an older name, a plant's.
    const whd = { case_id: "1", employer_slug: "jane-q-example", legal_name: "J Q EXAMPLE HOME", trade_name: "JQE", state: "NJ" };
    expect(read("SELECT * FROM whd_cases WHERE state = ?", ["NJ"], [whd]).rows).toEqual([
      { ...whd, employer_slug: "private-household-employer-1", legal_name: "Private household employer 1", trade_name: "Private household employer 1" },
    ]);
    const osha = { activity_nr: "9", estab_name: "EXAMPLE RESIDENCE", employer_slug: "jane-q-example", attorney_name: "Someone Else LLP" };
    expect(read("SELECT * FROM osha_inspections WHERE state = ?", ["NJ"], [osha]).rows).toEqual([
      { ...osha, estab_name: "Private household employer 1", employer_slug: "private-household-employer-1" },
    ]);
    // A firm's slug ties the row to the firm, never its employer's name to the firm's label.
    const filed = { case_number: "G-100-24001-000002", employer_name: "Acme Corp", attorney_slug: "exampel-law-group" };
    expect(read("SELECT * FROM perm_cases WHERE state = ?", ["CA"], [filed]).rows[0]).toMatchObject({ employer_name: "Acme Corp" });
  });

  it("masks an older file's spelling the list doesn't hold, by its row's slug, and the slug by its row's name", () => {
    // DOL's FY2008 to FY2023 files print spellings the entry never gathered; the history load maps them to today's
    // page slug. A name cell beside a slug cell of the same column pair is that slug's entity, whatever it prints.
    const older = {
      case_number: "A-16001-00001",
      employer_name: "ACME X HOLDING COMPANY OF OHIO",
      employer_slug: "acme-x-holdings",
      attorney_name: "EXAMPELL AND PARTNERS",
      attorney_slug: "exampel-law-group",
    };
    expect(read("SELECT * FROM perm_cases_history WHERE state = ?", ["OH"], [older]).rows).toEqual([
      { ...older, employer_name: "Employer", employer_slug: null, attorney_name: "Law firm 3", attorney_slug: "law-firm-3" },
    ]);
    // A page's own slug and name, and a camel-cased pair in a stored summary, the same way.
    const page = { slug: "exampel-law-group", name: "EXAMPELL AND PARTNERS LLP", total: 4 };
    expect(read("SELECT slug, name, total FROM perm_entities WHERE kind = ? AND rank > ?", ["attorney", 0], [page]).rows).toEqual([
      { slug: "law-firm-3", name: "Law firm 3", total: 4 },
    ]);
    const summary = JSON.stringify({ firms: [{ firmSlug: "exampel-law-group", firmName: "EXAMPELL AND PARTNERS", n: 2 }] });
    const got = read("SELECT json FROM perm_docs WHERE key = ?", ["x"], [{ json: summary }]).rows[0]!.json;
    expect(JSON.parse(got)).toEqual({ firms: [{ firmSlug: "law-firm-3", firmName: "Law firm 3", n: 2 }] });
    // A different employer on the same row keeps its name: only the pair of the cell that matched is masked.
    const mixed = { employer_name: "Big Co", employer_slug: "big-co", attorney_name: "Old Name LLP", attorney_slug: "exampel-law-group" };
    expect(read("SELECT * FROM perm_cases_history WHERE state = ?", ["OH"], [mixed]).rows[0]).toMatchObject({
      employer_name: "Big Co",
      employer_slug: "big-co",
      attorney_name: "Law firm 3",
    });
  });

  it("gives an entry without a number its plain label and no link", () => {
    const row = { employer_name: "ACME X HOLDINGS", employer_slug: "acme-x-holdings", n: 2 };
    expect(read("SELECT * FROM perm_cases WHERE state = ?", ["CA"], [row]).rows).toEqual([{ employer_name: "Employer", employer_slug: null, n: 2 }]);
  });

  it("scrubs a whole name out of other text, and leaves a part of one and an entity's own long name alone", () => {
    const titled = { job_title: "Researcher at Example Law Group, PLLC", employer_name: "Acme Corp" };
    expect(read("SELECT * FROM perm_cases WHERE state = ?", ["CA"], [titled]).rows[0]).toEqual({
      job_title: "Researcher at Law firm 3",
      employer_name: "Acme Corp",
    });
    const partial = { job_title: "Example Law researcher", employer_name: "Acme Corp" };
    expect(read("SELECT * FROM perm_cases WHERE state = ?", ["CA"], [partial]).rows[0]).toBe(partial);
    // An employer whose own name contains a firm's is a different company, kind-aware.
    const employer = { employer_name: "Example Law Group Holdings International Corporation of the Americas" };
    expect(read("SELECT * FROM perm_cases WHERE state = ?", ["CA"], [employer]).rows[0]).toBe(employer);
  });
});

describe("stored summaries", () => {
  it("walks the JSON: names to labels, slugs to neutral slugs, every number kept", () => {
    const doc = {
      employers: [
        { name: "Jane Q Example", slug: "jane-q-example", n: 2 },
        { name: "Acme Corp", slug: "acme-corp", n: 5 },
      ],
      firms: [["Example Law Group, PLLC", 12], ["Big Firm LLP", 30]],
      cases: [{ caseNumber: "G-100-25001-000001", employer: "Someone Else Entirely" }],
      note: "Most of these came from example-law-group-pllc and others, filed through the year.",
    };
    const [out] = read("SELECT json FROM perm_docs WHERE key = ?", ["summary"], [{ key: "summary", json: JSON.stringify(doc) }]).rows as { json: string }[];
    const back = JSON.parse(out!.json);
    expect(back.employers[0]).toEqual({ name: "Private household employer 1", slug: "private-household-employer-1", n: 2 });
    expect(back.employers[1]).toEqual(doc.employers[1]);
    expect(back.firms).toEqual([["Law firm 3", 12], ["Big Firm LLP", 30]]);
    expect(back.cases[0].employer).toBe("Private household employer 1");
    expect(out!.json).not.toMatch(/example law|jane q|example-law-group/i);
  });

  it("renames a summary's key that is a withheld slug or name", () => {
    const doc = { bySlug: { "jane-q-example": { held: 2 }, "acme-corp": { held: 5 } } };
    const [out] = read("SELECT json FROM perm_docs WHERE key = ?", ["holds"], [{ json: JSON.stringify(doc) }]).rows as { json: string }[];
    expect(JSON.parse(out!.json)).toEqual({ bySlug: { "private-household-employer-1": { held: 2 }, "acme-corp": { held: 5 } } });
  });

  it("folds two spellings of one name into one key without losing either's figures", () => {
    const doc = {
      bySlug: {
        "example-law-group-pllc": { held: 2, cases: ["A"], name: "Example Law Group, PLLC" },
        "example-law-group-pllc-2": { held: 3, cases: ["B"], name: "Example Law Group, PLLC" },
      },
      byName: { "Example Law Group, PLLC": 4, "EXAMPLE LAW GROUP PLLC": 1 },
    };
    const [out] = read("SELECT json FROM perm_docs WHERE key = ?", ["holds"], [{ json: JSON.stringify(doc) }]).rows as { json: string }[];
    expect(JSON.parse(out!.json)).toEqual({
      bySlug: { "law-firm-3": { held: 5, cases: ["A", "B"], name: "Law firm 3" } },
      byName: { "Law firm 3": 5 },
    });
  });

  it("scrubs a long text that isn't JSON", () => {
    const text = "Filed by EXAMPLE LAW GROUP, P.L.L.C. for clients; see /perm-attorneys/example-law-group-pllc for the record.";
    const [out] = read("SELECT note FROM policy_notices WHERE id = ?", [1], [{ note: text }]).rows as { note: string }[];
    expect(out!.note).toBe("Filed by Law firm 3 for clients; see /perm-attorneys/law-firm-3 for the record.");
  });
});

describe("an employer's pay by job (lca_employer_jobs)", () => {
  const row = { slug: "jane-q-example", name: "Jane Q Example", soc: "15-1252", n: 9 };

  it("names nobody in a job's list of employers", () => {
    const { rows } = read("SELECT slug, name, soc, n FROM lca_employer_jobs WHERE soc = ? AND fy = ?", ["15-1252", 0], [row]);
    expect(rows).toEqual([{ ...row, slug: neutralSlug(JANE), name: shownLabel(JANE) }]);
  });

  it("answers nothing asked by the real slug", () => {
    expect(read("SELECT slug, name, soc, n FROM lca_employer_jobs WHERE slug = ? AND fy = ?", ["jane-q-example", 0], [row]).rows).toEqual([]);
  });
});

describe("navigation lists", () => {
  it("drop the entity outright, so the neutral page is no search result of its own", () => {
    const rows = [{ slug: "example-law-group-pllc", name: "Example Law Group, PLLC" }, { slug: "big-firm-llp", name: "Big Firm LLP" }];
    expect(read("SELECT slug, name FROM perm_entities WHERE kind = 'attorney' AND rank > ? AND rank <= ?", [0, 5000], rows, { drop: true }).rows).toEqual([rows[1]]);
  });

  it("drop a finder row unless the neutral page asked", () => {
    const row = { slug: "jane-q-example", name: "Jane Q Example", perm_rank: 0.4 };
    expect(read("SELECT * FROM sponsor_index WHERE perm_rank > ?", [0.1], [row]).rows).toEqual([]);
    expect(read("SELECT * FROM sponsor_index WHERE slug = ?", ["private-household-employer-1"], [row]).rows).toEqual([
      { slug: "private-household-employer-1", name: "Private household employer 1", perm_rank: 0.4 },
    ]);
  });

  it("report which rows they kept, so a pager can count the rows it read", () => {
    const p = m.prepare("SELECT slug FROM perm_entities WHERE kind = ? AND slug IN (?, ?)", ["attorney", "a", "example-law-group-pllc"]);
    const got = m.maskIndexed([{ slug: "a" }, { slug: "example-law-group-pllc" }, { slug: "b" }], p.ctx);
    expect(got.kept).toEqual([0, 2]);
  });
});

describe("DOL's live answers, searches and refusals", () => {
  it("shows the label for a withheld name or case", () => {
    expect(m.shownName("JANE Q EXAMPLE")).toBe("Private household employer 1");
    expect(m.shownName("Another Spelling", "g-100-25001-000001")).toBe("Private household employer 1");
    expect(m.shownName("Acme Corp")).toBe("Acme Corp");
    expect(m.shownName(null)).toBeNull();
  });

  it("knows a search by the real name or slug, and not by the neutral one", () => {
    expect(m.isWithheldQuery("firm", "Example Law Group")).toBe(true);
    expect(m.isWithheldQuery("firm", "example-law-group-pllc-2")).toBe(true);
    expect(m.isWithheldQuery("firm", "law-firm-3")).toBe(false);
    expect(m.isWithheldQuery("employer", "Example Law Group")).toBe(false);
    expect(m.isWithheldQuery("any", "jane q example")).toBe(true);
    expect(m.isWithheldQuery("firm", "Example")).toBe(false);
  });

  it("finds a neutral page by its path, and a slug either way for refusals", () => {
    expect(m.neutralForPath("/perm-attorneys/law-firm-3")).toBe(FIRM);
    expect(m.neutralForPath("/perm-employers/law-firm-3")).toBeNull();
    expect(m.neutralForPath("/perm-employers/private-household-employer-1?x=1")).toBe(JANE);
    expect(m.withheldBySlug("firm", "exampel-law-group")).toBe(FIRM);
    expect(m.withheldBySlug("firm", "law-firm-3")).toBe(FIRM);
    expect(m.withheldBySlug("firm", "jane-q-example")).toBeNull();
  });

  it("does nothing at all when nothing is withheld", () => {
    const none = makeMasker([]);
    const rows = [{ slug: "example-law-group-pllc", name: "Example Law Group, PLLC" }];
    const p = none.prepare("SELECT * FROM perm_entities WHERE slug = ?", ["law-firm-3"]);
    expect(p.args).toEqual(["law-firm-3"]);
    expect(none.mask(rows, p.ctx)).toBe(rows);
    expect(none.isWithheldQuery("any", "Example Law Group")).toBe(false);
  });
});

describe("the spellings and rows that slipped past the masker until Nov 9 2026", () => {
  const more = makeMasker([
    ...entries,
    ...parseWithheld("smith-jones-llp|Smith & Jones, LLP|Law firm||4", "firm"),
    ...parseWithheld("j-q-sample|J Q Sample|Employer||5;societe-sample|Societe Sample|Employer||6;acme-cafe-inc|ACME CAFE, INC.|Employer||7", "employer"),
  ]);

  it("masks a SAM exclusion row on the neutral page, whatever its own kind column says", () => {
    const row = { kind: "Prohibition/Restriction", name: "JANE Q EXAMPLE", exclusion_type: "Ineligible" };
    const { rows } = read("SELECT kind, name, exclusion_type FROM sam_exclusions WHERE slug = ?", [neutralSlug(JANE)], [row]);
    expect(rows[0]?.name).toBe("Private household employer 1");
    expect(rows[0]?.exclusion_type).toBe("Ineligible");
  });

  it("still leaves a row alone when its kind names something that's never an entity", () => {
    const row = { kind: "occupation", name: "Jane Q Example" };
    expect(read("SELECT kind, name FROM perm_entities WHERE kind = ?", ["occupation"], [row]).rows[0]).toBe(row);
  });

  it("finds a name with an ampersand, spelled with the sign or the word", () => {
    expect(more.scrubText("Matter of Smith & Jones, LLP, decided in 2026")).toBe("Matter of Law firm 4, decided in 2026");
    expect(more.scrubText("Matter of Smith and Jones LLP")).toBe("Matter of Law firm 4");
  });

  it("finds a name whose initials print with or without spaces and periods", () => {
    expect(more.scrubText("Filed by J. Q. Sample last year")).toBe("Filed by Employer 5 last year");
    expect(more.scrubText("Filed by JQ Sample last year")).toBe("Filed by Employer 5 last year");
    expect(more.shownName("J. Q. SAMPLE LLC")).toBe("Employer 5");
  });

  it("matches a name printed with accents the list doesn't have", () => {
    expect(more.shownName("Société Sample")).toBe("Employer 6");
  });

  it("reads OSHA's and WHD's establishment and trade names as the employer's", () => {
    const p = more.prepare("SELECT estab_name, trade_name FROM osha_inspections WHERE state = ?", ["CA"]);
    expect(more.mask([{ estab_name: "ACME CAFE", trade_name: "Acme Cafe" }], p.ctx)).toEqual([{ estab_name: "Employer 7", trade_name: "Employer 7" }]);
  });
});

describe("an older spelling of a withheld firm (Nov 21 2026)", () => {
  // The older PERM and H-1B files print a firm under spellings the list may not hold, and an older row now carries
  // its firm's page slug, or its own name's, so the rankings count it. The site joins a spelling to a page by its
  // entity key (src/lib/entitySlug.ts, scripts/entity_identity.py), so the masker reads that key too, and a row whose
  // firm slug is the withheld firm's prints no other name beside it.
  const older = [
    { case_number: "A-17001-00001", attorney_name: "The Example Law Group & Company", attorney_slug: "the-example-law-group-company" },
    { case_number: "A-17001-00002", attorney_name: "ExampleLaw Group P.L.L.C.", attorney_slug: "examplelaw-group-p-l-l-c" },
    { case_number: "I-200-19001-0000003", attorney_name: "EXAMPLE LAW GROUP &amp; CO.", attorney_slug: "example-law-group-amp-co" },
  ];

  it("masks a spelling whose name key differs but whose entity key is the firm's", () => {
    for (const row of older) {
      expect(nameKey(row.attorney_name)).not.toBe(nameKey(FIRM.name));
      const { rows } = read("SELECT * FROM perm_cases_history WHERE case_number = ?", [row.case_number], [row]);
      expect(rows).toEqual([{ case_number: row.case_number, attorney_name: "Law firm 3", attorney_slug: "law-firm-3" }]);
    }
  });

  it("drops it when a search or an old address asks by it", () => {
    expect(m.isWithheldQuery("firm", "The Example Law Group & Company")).toBe(true);
    expect(m.isWithheldQuery("firm", "the-example-law-group-company")).toBe(true);
    expect(read("SELECT * FROM perm_cases_history WHERE attorney_slug = ?", ["examplelaw-group-p-l-l-c"], [older[1]]).rows).toEqual([]);
  });

  it("masks every spelling printed beside the withheld firm's slug, whatever its key", () => {
    const filled = { case_number: "A-16001-00009", attorney_name: "Oldname Partners Immigration", attorney_slug: "example-law-group-pllc", wage: 1 };
    expect(read("SELECT * FROM perm_cases_history WHERE case_number = ?", [filled.case_number], [filled]).rows).toEqual([
      { ...filled, attorney_name: "Law firm 3", attorney_slug: "law-firm-3" },
    ]);
    const ranked = { slug: "oldname-partners-immigration", name: "Exampel Law Group", rank: 7, linked: 0 };
    expect(read("SELECT * FROM firm_ranks WHERE program = ? AND fy = ?", ["perm", 2019], [ranked]).rows).toEqual([
      { slug: "law-firm-3", name: "Law firm 3", rank: 7, linked: 0 },
    ]);
  });

  it("leaves another firm, and another kind's cells, as they were", () => {
    const rows = [
      { attorney_name: "Example Law Partners", attorney_slug: "example-law-partners" },
      { attorney_name: "Exemplary Law Group", attorney_slug: "exemplary-law-group" },
      { slug: "big-firm-llp", name: "Big Firm LLP" },
    ];
    for (const row of rows) expect(read("SELECT * FROM firm_ranks WHERE fy = ?", [2019], [row]).rows[0]).toBe(row);
    const mixed = { employer_name: "Example Law Group & Company", employer_slug: "acme", attorney_slug: "example-law-group-pllc" };
    expect(read("SELECT * FROM perm_cases WHERE state = ?", ["CA"], [mixed]).rows[0]).toEqual({ ...mixed, attorney_slug: "law-firm-3" });
  });

  it("does the same inside a stored summary", () => {
    const doc = { firms: [{ slug: "example-law-group-pllc", name: "Oldname Partners Immigration", n: 4 }, { name: "The Example Law Group & Co", n: 2 }] };
    const [out] = read("SELECT json FROM perm_docs WHERE key = ?", ["firms"], [{ json: JSON.stringify(doc) }]).rows as { json: string }[];
    expect(JSON.parse(out!.json)).toEqual({ firms: [{ slug: "law-firm-3", name: "Law firm 3", n: 4 }, { name: "Law firm 3", n: 2 }] });
  });
});

describe("the work per cell", () => {
  it("works out each text's match once, so a name read again on the next row or request costs a lookup", () => {
    const rows = () =>
      Array.from({ length: 50 }, (_, i) => ({
        employer_name: `Ordinary Employer ${i % 5} Inc`,
        attorney_name: `Plain Firm ${i % 3} LLP`,
        job_title: "Software Engineer",
      }));
    const p = m.prepare("SELECT employer_name, attorney_name, job_title FROM perm_cases WHERE employer_slug = ?", ["x"]);
    const normalize = vi.spyOn(String.prototype, "normalize");
    try {
      const first = m.mask(rows(), p.ctx);
      const firstCalls = normalize.mock.calls.length;
      normalize.mockClear();
      const again = m.mask(rows(), p.ctx);
      expect(again).toEqual(first);
      expect(firstCalls).toBeGreaterThan(0);
      expect(normalize.mock.calls.length).toBe(0);
    } finally {
      normalize.mockRestore();
    }
  });

  it("still masks a withheld name met again after an ordinary one, and never mixes kinds", () => {
    const p = m.prepare("SELECT employer_name, attorney_name FROM perm_cases WHERE employer_slug = ?", ["x"]);
    const once = m.mask([{ employer_name: "Jane Q Example", attorney_name: "Example Law Group, PLLC" }], p.ctx);
    const twice = m.mask([{ employer_name: "Jane Q Example", attorney_name: "Example Law Group, PLLC" }], p.ctx);
    expect(twice).toEqual(once);
    expect(JSON.stringify(twice)).not.toContain("Jane Q Example");
    expect(JSON.stringify(twice)).not.toContain("Example Law Group");
  });

  it("answers every spelling the same from memory as worked out fresh, in any order and past the memory's limit", () => {
    const spellings = entries
      .flatMap((e) => [e.name, ...e.names, ...e.slugs])
      .flatMap((s) => [s, s.toUpperCase(), s.toLowerCase(), `The ${s}`, `${s} & Co.`, s.replace(/e/g, "\u00e9"), ` ${s} `, `Note about ${s} for the record`]);
    const texts = [...spellings, "Ordinary Employer Inc", "Plain Firm LLP", "Software Engineer", "law", "jane", ""];
    const columns = ["employer_name", "employer_slug", "attorney_name", "attorney_slug", "job_title", "name", "slug"];
    const sql = `SELECT ${columns.join(", ")} FROM perm_cases WHERE state = ?`;
    const one = (masker: typeof m, column: string, text: string) => {
      const { ctx } = masker.prepare(sql, ["CA"]);
      return masker.mask([{ [column]: text }], ctx);
    };
    const fresh = new Map(columns.flatMap((c) => texts.map((x) => [`${c}|${x}`, one(makeMasker(entries), c, x)] as const)));
    const warm = makeMasker(entries);
    const pass = (cols: string[], list: string[]) => {
      for (const c of cols) for (const x of list) expect(one(warm, c, x), `${c}: ${x}`).toEqual(fresh.get(`${c}|${x}`));
    };
    pass(columns, texts);
    pass([...columns].reverse(), [...texts].reverse());
    // Past its limit the memory starts over; nothing it forgot is printed.
    const { ctx } = warm.prepare(sql, ["CA"]);
    warm.mask(Array.from({ length: 20_001 }, (_, i) => ({ employer_name: `Filler Employer ${i}` })), ctx);
    pass(columns, texts);
    // And the comparison means something: both kinds are masked in their own column.
    expect(JSON.stringify(fresh.get(`employer_name|${JANE.name}`))).not.toContain(JANE.name);
    expect(JSON.stringify(fresh.get(`attorney_name|${FIRM.name}`))).not.toContain(FIRM.name);
    expect(fresh.get("employer_name|Ordinary Employer Inc")).toEqual([{ employer_name: "Ordinary Employer Inc" }]);
  });
});

describe("an email address is never printed for a name", () => {
  // With names withheld and with none: the rule doesn't wait for a list.
  for (const [who, masker] of [["a list", m], ["no list", makeMasker([])]] as const) {
    const ask = (sql: string, args: unknown[], rows: object[], opts?: { drop?: boolean }) => {
      const p = masker.prepare(sql, args);
      return masker.maskIndexed(rows, p.ctx, opts);
    };
    const ADDRESS = "pat@example.com";

    it(`leaves a page, a facet line and a group out (${who})`, () => {
      const pages = ask("SELECT slug, name FROM perm_entities WHERE kind = ? AND rank > ?", ["employer", 0], [
        { slug: "widgets", name: "Example Widgets Inc" },
        { slug: "pat-example-com", name: ADDRESS },
        { slug: "cafe", name: "Cafe @ The Example" },
      ]);
      expect(pages.rows).toEqual([{ slug: "widgets", name: "Example Widgets Inc" }, { slug: "cafe", name: "Cafe @ The Example" }]);
      expect(pages.kept).toEqual([0, 2]);
      const facets = ask("SELECT facet, key, label, n FROM perm_entity_facets WHERE kind = ? AND slug = ?", ["employer", "widgets"], [
        { facet: "attorney", key: "pat-example-com", label: ADDRESS, n: 2 },
        { facet: "city", key: "boston", label: "Boston", n: 2 },
      ]);
      expect(facets.rows).toHaveLength(1);
      expect(ask("SELECT employer_name, COUNT(*) AS n FROM perm_cases GROUP BY employer_name", [], [{ employer_name: ADDRESS, n: 1 }]).rows).toEqual([]);
    });

    it(`keeps a case, with nobody named and no link (${who})`, () => {
      const one = { case_number: "G-100-25001-000500", employer_name: ADDRESS, employer_slug: "pat-example-com", attorney_name: "Pier Example PC, jo@example.net", attorney_slug: "pier-example-pc-jo-example-net", status: "certified" };
      expect(ask("SELECT * FROM perm_cases WHERE employer_slug = ?", ["x"], [one], { drop: true }).rows).toEqual([
        { ...one, employer_name: null, employer_slug: null, attorney_name: "Pier Example PC", attorney_slug: null },
      ]);
      // A case asked for by its number is found, whatever columns came back.
      expect(ask("SELECT employer_name, status FROM perm_case_status WHERE case_number = ?", ["G-100-25001-000500"], [{ employer_name: ADDRESS, status: "x" }]).rows)
        .toEqual([{ employer_name: null, status: "x" }]);
    });

    it(`takes the line out of a stored summary, and leaves every other text (${who})`, () => {
      const json = JSON.stringify({ firms: [{ slug: "a", name: ADDRESS }, { slug: "b", name: "Harbor Example LLP" }], cases: [{ caseNumber: "G-1", employerName: ADDRESS }] });
      const [doc] = ask("SELECT json FROM perm_docs WHERE key = ?", ["x"], [{ json }]).rows as { json: string }[];
      expect(JSON.parse(doc!.json)).toEqual({ firms: [{ slug: "b", name: "Harbor Example LLP" }], cases: [{ caseNumber: "G-1", employerName: null }] });
      const job = { case_number: "H-300-25001-000001", employer_name: "Example Farm", apply_email: "jobs@example.com", duties: "Write to jobs@example.com" };
      expect(ask("SELECT * FROM seasonal_postings WHERE case_number = ?", ["H-300-25001-000001"], [job]).rows).toEqual([job]);
    });
  }
});
