import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { DATASET_COVERAGE, DATASET_LABELS } from "../datasetCoverage";
import { bulletinSource, publicCadence, publicSource } from "../sourceWords";

/**
 * A page says whose data a figure is. It never says how the site collects it: the address asked, how often, with what
 * tool, which sites turn scripts away, or which group a report came from.
 */
const HOW_WE_COLLECT =
  /recaptcha|robots\.txt|\bscripts?\b|in a browser|automated (reader|client|read)|\bparser\b|small model|\bour (daily |nightly |own )?sweep|read (every|once a|each time|by hand)|whatsapp|telegram|discord|facebook|reddit/i;

describe("what a page says about a source", () => {
  it("replaces an address our program asks with whose data it is", () => {
    expect(publicSource("perm-case-status", "flag.dol.gov/recaptcha/caseStatus (DOL, direct)")).toBe("DOL's case status search (flag.dol.gov)");
    expect(publicSource("visa-bulletin", "travel.state.gov (the bulletin's tables, read in a browser; the site refuses automated clients)")).toBe(
      "State Department visa bulletin (travel.state.gov)",
    );
  });

  it("keeps an agency's own page as stored", () => {
    expect(publicSource("i485-inventory", "USCIS employment-based I-485 inventory (uscis.gov)")).toBe("USCIS employment-based I-485 inventory (uscis.gov)");
  });

  it("never prints a group's or a sheet's address", () => {
    expect(publicSource("community-posts-telegram", "https://t.me")).toBe("Cases people reported");
    expect(publicSource("community-sheet-seattle-fo", "https://docs.google.com/spreadsheets/d/x")).toBe("Cases people reported");
  });

  it("falls back to the short name for a new dataset whose row names a tool", () => {
    expect(publicSource("ice-detention", "ice.gov workbooks, read in a browser")).toBe("ICE detention statistics");
  });

  it("prints the agency's schedule and drops ours", () => {
    expect(publicCadence("Quarterly")).toBe("Quarterly");
    expect(publicCadence("monthly, posted months late")).toBe("monthly, posted months late");
    expect(publicCadence("monthly, copied in a browser (State refuses scripts)")).toBe("monthly");
    expect(publicCadence("closed May 2021; SBA's release read monthly")).toBe("closed May 2021");
    for (const ours of ["Daily", "hourly", "Every 30 minutes", "a few times a day", "by hand", "weekly, copied in a browser (robots.txt closes /api/)", ""]) {
      expect(publicCadence(ours), ours).toBe("");
    }
  });

  it("holds every dataset's sentence and name to the rule", () => {
    for (const [id, { text }] of Object.entries(DATASET_COVERAGE)) expect(text, id).not.toMatch(HOW_WE_COLLECT);
    for (const [id, label] of Object.entries(DATASET_LABELS)) expect(label, id).not.toMatch(HOW_WE_COLLECT);
  });

  it("holds what the ingests store to the rule once it's through here", () => {
    // Every source line the ingest scripts name, as a page would print it.
    const dir = join(__dirname, "..", "..", "..", "scripts");
    const stored = readdirSync(dir)
      .filter((f) => f.endsWith(".py") && !f.startsWith("test_"))
      .flatMap((f) => [...readFileSync(join(dir, f), "utf8").matchAll(/^\w*SOURCE\w*\s*=\s*"([^"]+)"/gm)].map((m) => m[1]!));
    expect(stored.length).toBeGreaterThan(20);
    for (const s of stored) expect(publicSource("an-unlisted-dataset", s), s).not.toMatch(/recaptcha|robots|browser|\bscripts?\b|\bAPI\b/i);
  });
});

describe("a visa bulletin's source address", () => {
  it("is an address, never the stored note on how it was read", () => {
    const own = "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin/2025/visa-bulletin-for-may-2025.html";
    expect(bulletinSource(own)).toBe(own);
    for (const stored of ["travel.state.gov (the bulletin's tables, read in a browser; the site refuses automated clients)", null]) {
      expect(bulletinSource(stored)).toBe("https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html");
    }
  });
});
