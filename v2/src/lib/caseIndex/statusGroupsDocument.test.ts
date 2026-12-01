/**
 * scripts/data/status_groups.json is what the TypeScript rule says, and the rule agrees with the sweeps.
 *
 * The JSON is the Python builder's only copy of the status rule, so a change to statusTone.ts or to USCIS's group
 * list that isn't written through fails here. Rewrite it with:
 *   WRITE_STATUS_GROUPS=1 pnpm vitest run src/lib/caseIndex/statusGroupsDocument.test.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { USCIS_STATUS_GROUPS } from "@/lib/uscis/statusGroups";
import { FINAL_GROUPS, USCIS_KEY_GROUP, USCIS_SAMPLE_ALIAS, dolStatusGroup, uscisStatusGroup } from "./statusGroups";
import {
  DOL_FILE_WORDS,
  DOL_FINAL_SETS,
  dolWords,
  statusGroupsDocument,
  type DolProgram,
} from "./statusGroupsDocument";

const PATH = resolve(process.cwd(), "scripts/data/status_groups.json");
const PROGRAMS: DolProgram[] = ["perm", "pwd", "lca", "seasonal"];

/**
 * Words whose tint and the sweep's final set disagree, each with why. PERM's DETERMINATION ISSUED is a decision
 * "issued" whose outcome the live status hasn't settled to (permStatus.ts): the tint reads it as granted, the PERM
 * sweep keeps checking it. None is held live on Dec 1 2026; a second word here needs the same reason written down.
 */
const TINT_FINAL_DISAGREE: ReadonlySet<string> = new Set(["perm:DETERMINATION ISSUED"]);

describe("scripts/data/status_groups.json", () => {
  it("is what the TypeScript rule builds (WRITE_STATUS_GROUPS=1 rewrites it)", () => {
    const built = statusGroupsDocument();
    if (process.env.WRITE_STATUS_GROUPS === "1") writeFileSync(PATH, `${JSON.stringify(built, null, 2)}\n`);
    const onDisk: unknown = JSON.parse(readFileSync(PATH, "utf8"));
    expect(onDisk).toEqual(JSON.parse(JSON.stringify(built)));
  });
});

describe("the DOL words", () => {
  it.each(PROGRAMS)("%s: every word in the sweep's final set is in a decided group", (program) => {
    for (const word of DOL_FINAL_SETS[program]) {
      expect(FINAL_GROUPS.has(dolStatusGroup(word)), `${program}: ${word} is ${dolStatusGroup(word)}`).toBe(true);
    }
  });

  it.each(PROGRAMS)("%s: every word the sweep keeps checking is waiting", (program) => {
    const finals = new Set([...DOL_FINAL_SETS[program]].map((s) => s.toUpperCase()));
    const files = new Set(DOL_FILE_WORDS[program]);
    for (const word of dolWords(program)) {
      if (finals.has(word) || files.has(word) || TINT_FINAL_DISAGREE.has(`${program}:${word}`)) continue;
      expect(dolStatusGroup(word), `${program}: ${word}`).toBe("waiting");
    }
  });

  it.each(PROGRAMS)("%s: every word of DOL's file is decided, but the one older LCA still in review", (program) => {
    for (const word of DOL_FILE_WORDS[program]) {
      const open = program === "lca" && word.startsWith("PENDING ");
      expect(FINAL_GROUPS.has(dolStatusGroup(word)), `${program}: ${word} is ${dolStatusGroup(word)}`).toBe(!open);
    }
  });

  it("keeps its list of disagreements to words that still disagree", () => {
    for (const key of TINT_FINAL_DISAGREE) {
      const [program, word] = key.split(":") as [DolProgram, string];
      const final = [...DOL_FINAL_SETS[program]].includes(word);
      expect(FINAL_GROUPS.has(dolStatusGroup(word)) !== final, key).toBe(true);
    }
  });

  it("puts an empty status in no decided group", () => {
    expect(dolStatusGroup("")).toBe("other");
    expect(dolStatusGroup("  ")).toBe("other");
    expect(dolStatusGroup(" certified ")).toBe("approved");
    expect(dolStatusGroup("Post-Cert  Request Pending")).toBe("waiting");
  });
});

describe("the USCIS groups", () => {
  it("maps every group the site lists, and nothing it doesn't", () => {
    const keys = new Set(USCIS_STATUS_GROUPS.map((g) => g.key));
    expect(new Set(Object.keys(USCIS_KEY_GROUP))).toEqual(keys);
  });

  it("maps every group the sample writes", () => {
    // ingest_uscis_sample.py's GROUPS, read as text: the sample's own vocabulary.
    const source = readFileSync(resolve(process.cwd(), "scripts/ingest_uscis_sample.py"), "utf8");
    const m = /^GROUPS = frozenset\(\{([^}]*)\}\)/m.exec(source);
    expect(m, "GROUPS in ingest_uscis_sample.py").not.toBeNull();
    const sampleGroups = [...m![1]!.matchAll(/"([a-z-]+)"/g)].map((x) => x[1]!);
    expect(sampleGroups.length).toBeGreaterThanOrEqual(10);
    for (const g of sampleGroups) {
      const key = USCIS_SAMPLE_ALIAS[g] ?? g;
      expect(USCIS_KEY_GROUP[key], g).toBeDefined();
    }
  });

  it("reads a title before the sample's group, whatever its casing", () => {
    expect(uscisStatusGroup("Case Was Approved", "waiting")).toEqual({ group: "approved", final: true });
    expect(uscisStatusGroup("case was approved")).toEqual({ group: "approved", final: true });
    expect(uscisStatusGroup("Request for Additional Evidence Was Sent")).toEqual({ group: "waiting", final: false });
    expect(uscisStatusGroup("Some New Wording", "denied")).toEqual({ group: "denied", final: true });
    expect(uscisStatusGroup("Some New Wording", "other")).toEqual({ group: "other", final: false });
    expect(uscisStatusGroup("Some New Wording")).toEqual({ group: "other", final: false });
  });
});
