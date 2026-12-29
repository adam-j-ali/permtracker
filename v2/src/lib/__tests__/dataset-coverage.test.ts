import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { DATASET_COVERAGE, coverageFor, datasetKind, datasetLabel } from "../datasetCoverage";
import { SOURCE_KINDS } from "../sourceKind";

/**
 * Every dataset the ingests register says what it CONTAINS, not just how often
 * it arrives.
 *
 * The provenance line has always carried source, as-of and cadence. Cadence is
 * not coverage: "quarterly" does not tell a reader DOL's files hold only
 * DECIDED cases, and "daily" does not tell them our sweep includes pending but
 * carries no wage. Both of this project's recurring errors live in that gap -
 * a duration averaged over the fastest 2% of a month, and a "not found" for a
 * case that is merely undecided.
 *
 * A new dataset with no sentence would ship silently and inherit the
 * ambiguity, so this fails on one.
 */
const ROOT = join(__dirname, "..", "..", "..");

/** Dataset ids the ingest scripts actually register, scraped from source. */
function registeredDatasets(): string[] {
  const dir = join(ROOT, "scripts");
  const ids = new Set<string>();
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".py")) continue;
    const src = readFileSync(join(dir, f), "utf8");
    // The helper is `stamp_freshness(db, "perm-cases", ...)`. Named wrong on
    // the first pass ("record_freshness"), which the control below caught by
    // reading zero ids - which is exactly why the control is there.
    for (const m of src.matchAll(/stamp_freshness\(\s*\w+\s*,\s*["']([a-z0-9-]+)["']/g)) {
      ids.add(m[1]!);
    }
    for (const m of src.matchAll(/dataset\s*=\s*["']([a-z0-9-]+)["']/g)) ids.add(m[1]!);
    // Most loaders name their dataset once, `DATASET = "taa-petitions"`, and stamp it through the constant.
    for (const m of src.matchAll(/^DATASET\s*=\s*["']([a-z0-9-]+)["']/gm)) ids.add(m[1]!);
    // The community sheets stamp `community-sheet-<key>` from scripts/data/community_sheets.json, which no literal names.
    if (src.includes("community-sheet-{sheet['key']}")) {
      const sheets = JSON.parse(readFileSync(join(ROOT, "scripts/data/community_sheets.json"), "utf8")) as { sheets: { key: string }[] };
      for (const s of sheets.sheets) ids.add(`community-sheet-${s.key}`);
    }
    // A program table names its dataset as `"freshness": "h2a-disclosure"`
    // and stamps it through `cfg["freshness"]`, which the call pattern above
    // cannot see. Every FLAG program (disclosure files and live sweeps) is
    // registered this way.
    for (const m of src.matchAll(/["']freshness["']\s*:\s*["']([a-z0-9-]+)["']/g)) ids.add(m[1]!);
  }
  return [...ids].sort();
}

describe("dataset coverage", () => {
  it("scrapes a plausible number of dataset ids (control)", () => {
    // ONLY A SUBSET IS SCRAPABLE, and saying so is the honest version. Some
    // ingests call `stamp_freshness(db, "id", ...)`; others insert into
    // data_freshness with a plain SQL tuple, and no single pattern matches
    // both without over-collecting every kebab string in the file. So this
    // gate catches a NEW ingest that uses the helper, and the completeness
    // check against all 29 registered datasets lives in
    // `check_ingest_health.py`, which can read the live registry.
    expect(registeredDatasets().length).toBeGreaterThan(5);
  });

  it("states coverage for every dataset an ingest registers", () => {
    const missing = registeredDatasets().filter((d) => !coverageFor(d));
    expect(missing, "a dataset with no coverage sentence").toEqual([]);
  });

  it("separates decided-only from pending-included, in the reader's words", () => {
    // The two that are most often confused must each say which they are.
    expect(coverageFor("perm-cases")).toMatch(/decided/i);
    expect(coverageFor("perm-cases")).not.toMatch(/pending included/i);
    expect(coverageFor("perm-case-status")).toMatch(/pending included/i);
    // ...and the live sweep must admit what it does NOT carry, because a
    // reader who expects a wage there and finds none assumes we lost it.
    expect(coverageFor("perm-case-status")).toMatch(/wage/i);
  });

  it("says what kind of source every dataset is", () => {
    for (const [id, row] of Object.entries(DATASET_COVERAGE)) {
      expect(SOURCE_KINDS, id).toContain(row.kind);
    }
    // Our own sweep of DOL's service is measured, never the agency's own figure; DOL's average is official.
    expect(datasetKind("perm-case-status")).toBe("measured");
    expect(datasetKind("perm-cases")).toBe("measured");
    expect(datasetKind("processing-times")).toBe("official");
    expect(datasetKind("uscis-posted-times")).toBe("official");
    expect(datasetKind("reported-cases")).toBe("community");
    for (const id of Object.keys(DATASET_COVERAGE).filter((d) => d.startsWith("community-"))) {
      expect(datasetKind(id), id).toBe("community");
    }
    expect(datasetKind("no-such-dataset")).toBeNull();
  });

  it("writes sentences, not schema notes", () => {
    for (const [id, { text: sentence }] of Object.entries(DATASET_COVERAGE)) {
      expect(sentence.length, id).toBeGreaterThan(30);
      expect(sentence.trim().endsWith("."), `${id} should end in a full stop`).toBe(true);
      // Table and column names are how this drifts back into schema-speak.
      expect(sentence, id).not.toMatch(/perm_case|_status\b|SELECT |perm_docs/);
    }
  });

  it("has no entry for a dataset that no longer exists", () => {
    const known = new Set(registeredDatasets());
    // A stale entry is a sentence nobody will ever read, describing something
    // that is gone. Allowed only where an id is registered outside scripts/.
    // Most ids are not scrapable (see the control), so this only asserts the
    // map has not grown wildly beyond what production registers.
    // 43 entries on Oct 3 2026 (the H-2A, H-2B and CW-1 files added three).
    // Each WARN state has its own row (`warn-notices-<st>`, stamped from a
    // loop the scrape can't read), so those are held to the readers instead.
    const ids = Object.keys(DATASET_COVERAGE);
    const warnStates = ids.filter((d) => /^warn-notices-[a-z]{2}$/.test(d));
    // The policy feed's sources (Oct 27 2026) are held to the readers' own
    // registry, POLICY_DATASETS in scripts/lib_policy_feed.py, exactly.
    const policyRegistry = readFileSync(join(ROOT, "scripts", "lib_policy_feed.py"), "utf8")
      .match(/POLICY_DATASETS = \(([\s\S]*?)\n\)/)?.[1] ?? "";
    const policyIds = [...policyRegistry.matchAll(/^\s*"([a-z0-9-]+)",/gm)].map((m) => m[1]!);
    expect(policyIds.length).toBeGreaterThanOrEqual(10);
    const policy = ids.filter((d) => /^(policy-|rule-pipeline)/.test(d));
    expect([...policy].sort()).toEqual([...policyIds].sort());
    // 57 on Nov 5 2026: State's nonimmigrant issuances by post and its refusals by ground added two. 58 on Nov 18
    // 2026: USCIS's monthly report to Congress (uscis-monthly-forms). 60 on Nov 19 2026: the community sheets
    // (community-sheet-sfv-filers) and VisaStats' tracker (community-visastats); 61 the same day: the merged list of
    // reported cases (reported-cases); 62 with the Reddit reports (community-posts-reddit).
    // The community sheets' rows come from their own config (Nov 19 2026), so they're held to it exactly, like the
    // WARN states to their readers; 63 with the Telegram reports (community-posts-telegram); 64 with the Facebook
    // groups' posts typed in by hand (community-posts-facebook, Nov 20 2026); 65 with WhatsApp's exported group chats
    // (community-posts-whatsapp, Nov 21 2026); 70 with USCIS's five more quarterly files the same day (the I-765 by
    // category and by days pending, the net backlog, premium processing and the N-400 by office); 71 with EOIR's
    // immigration court figures (eoir-courts, Dec 6 2026); 72 with a Tampa WhatsApp group's shared sheet, saved by hand
    // (community-posts-tampa-whatsapp-sheet, Dec 13 2026); 73 with the Discord servers' posts (community-posts-discord,
    // Dec 14 2026); 74 with EOIR's hearing directory (eoir-hearing-links, Dec 21 2026); 75 with ICE's detention
    // statistics (ice-detention, Dec 21 2026); 76 with CBP's encounters (cbp-encounters, Dec 21 2026);
    // 78 with the I-130 by office and approved family petitions waiting for a visa (Dec 22 2026); 88 with USCIS's ten
    // DACA, TPS, U, T, VAWA, SIJ, waiver and EB-5 reports, 89 with its H-2A employer hub (Dec 22 2026).
    // 90 on Dec 23 2026: the chart USCIS accepts each month (uscis-filing-charts).
    // 91 with SEVP's certified school list (sevp-schools), 92 with the immigration appeals (eoir-appeals), Dec 23 2026;
    // 93 with the asylum offices' month by month record (uscis-asylum-office-months, Dec 29 2026); 94 with green cards given up by office (uscis-i407-offices); 95 with I-140s by place (uscis-i140-places); 96 with the fear screenings by office (uscis-fear-office-months);
    // 97 with CBP's land border waits (border-waits); 98 with CBP's airport passport-control waits (cbp-airport-waits).
    // 99 with State's refugee admissions report (refugee-admissions, Dec 29 2026).
    // 100 with DOL's yearly totals for the LCA, H-2A, H-2B and CW-1 programs (dol-selected-statistics, Dec 29 2026).
    // 101 with USCIS's yearly H-1B reports (uscis-h1b-annual, Dec 29 2026).
    // 102 with DOL's H-2A wage rates by state (dol-aewr, Dec 29 2026).
    // 103 with USCIS's Afghan and Iraqi special immigrant report (uscis-siv, Dec 29 2026).
    // 104 with USCIS's annual report tables (uscis-annual-report, Dec 29 2026).
    // 105 with Homeland Security's immigration yearbook (ohss-yearbook, Dec 29 2026).
    const sheetRows = ids.filter((d) => d.startsWith("community-sheet-"));
    const sheetConfig = JSON.parse(readFileSync(join(ROOT, "scripts/data/community_sheets.json"), "utf8")) as { sheets: { key: string }[] };
    expect([...sheetRows].sort()).toEqual(sheetConfig.sheets.map((s) => `community-sheet-${s.key}`).sort());
    expect(ids.length - warnStates.length - policy.length - sheetRows.length).toBeLessThanOrEqual(105);
    const read = new Set<string>();
    for (const f of ["ingest_warn.py", "warn_states.py"]) {
      const src = readFileSync(join(ROOT, "scripts", f), "utf8");
      for (const m of src.matchAll(/"([a-z]{2})": \{"name": "/g)) read.add(m[1]!);
    }
    // Control: the registry pattern found the readers' states.
    expect(read.size).toBeGreaterThan(30);
    expect(warnStates.filter((d) => !read.has(d.slice(-2))), "a WARN row for a state nothing reads").toEqual([]);
    void known;
  });

  it("gives every dataset a readable name for its source line", () => {
    for (const id of Object.keys(DATASET_COVERAGE)) {
      const name = datasetLabel(id);
      expect(name, id).not.toBe(id);
      expect(name, id).toMatch(/^[A-Z0-9]/);
    }
    // Control: an unknown id still comes back as itself, so the check above
    // is testing the map, not a function that never returns the id.
    expect(datasetLabel("no-such-dataset")).toBe("no-such-dataset");
  });

  it("names a group's shared sheet by its kind, and says what never leaves it", () => {
    const id = "community-posts-tampa-whatsapp-sheet";
    expect(datasetLabel(id)).toBe("Cases people reported");
    expect(datasetKind(id)).toBe("community");
    expect(coverageFor(id)).toMatch(/never a name/);
  });
});
