/** A filter only DOL's quarterly files can answer says what it leaves out, or a reader takes the count for every case. */
import { describe, expect, it } from "vitest";

import { fileOnlyNote, waitingUnfiled } from "../fileOnly";
import { EMPTY_QUERY, type SearchQuery } from "../query";

const THROUGH = { perm: "2026-09-30", pwd: "2026-09-30", lca: "2026-06-30" };
const note = (q: Partial<SearchQuery>) => fileOnlyNote({ ...EMPTY_QUERY, ...q }, THROUGH);

describe("fileOnlyNote", () => {
  it("names the filters, the programs cut short and the day each file runs through", () => {
    expect(note({ programs: ["perm"], states: ["TX"], wageMin: 100_000 })).toBe(
      "DOL gives a case's state and wage only once its quarterly file prints the decision, so this leaves out PERM cases decided after September 30, 2026, and those still waiting",
    );
    expect(note({ states: ["TX"] })).toContain("PERM cases and wage requests decided after September 30, 2026 and LCAs decided after June 30, 2026");
  });

  it("holds a worker's visa and citizenship against PERM alone", () => {
    expect(note({ visas: ["H-1B"] })).toContain("leaves out PERM cases decided after");
    expect(note({ programs: ["lca"], visas: ["H-1B"] })).toBeNull();
    expect(note({ countries: ["INDIA"], states: ["TX"] })).not.toMatch(/LCAs|wage requests/);
  });

  it("says nothing when nothing is left out", () => {
    expect(note({ programs: ["perm"], text: "engineer" })).toBeNull();
    expect(note({ programs: ["h2a"], states: ["TX"] })).toBeNull();
    expect(note({ programs: ["perm"], states: ["TX"], decidedTo: "2026-09-30" })).toBeNull();
    expect(fileOnlyNote({ ...EMPTY_QUERY, states: ["TX"] }, {})).toBeNull();
  });

  it("tells a search of waiting cases why it finds none", () => {
    expect(waitingUnfiled({ ...EMPTY_QUERY, groups: ["waiting"], firms: ["a-firm"] })).toContain("no case still waiting is found by it");
    expect(waitingUnfiled({ ...EMPTY_QUERY, groups: ["waiting"] })).toBeNull();
  });
});
