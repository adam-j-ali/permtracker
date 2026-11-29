/**
 * A block card's form picks (several forms at once, Nov 27 2026: "can the page look at both I-485 and EAD for
 * example? ... can u mix and match?") and the I-485J card's own word for its waiting cases.
 */
import { describe, expect, it } from "vitest";

import {
  NOT_UPDATED_LABEL,
  blockFormChoices,
  blockShareLineMany,
  formPicksHash,
  readFormPicks,
  togglePick,
} from "@/lib/uscisSample";

const choices = blockFormChoices({
  "I-765": [{ grp: "approved", status: "", n: 600 }, { grp: "waiting", status: "", n: 400 }],
  "I-485": [{ grp: "approved", status: "", n: 100 }, { grp: "waiting", status: "", n: 300 }],
  "I-485J": [{ grp: "waiting", status: "Case Was Received", n: 99 }, { grp: "closed", status: "", n: 1 }],
});

describe("readFormPicks", () => {
  it("reads every form a shared link names, in its order, whatever the case", () => {
    expect(readFormPicks("#form=i-485,I-765", choices)).toEqual({ picks: ["I-485", "I-765"], missing: [] });
  });
  it("reads the one-form links already shared", () => {
    expect(readFormPicks("#form=I-765", choices)).toEqual({ picks: ["I-765"], missing: [] });
  });
  it("opens on every form with no pick, or a link that isn't one", () => {
    expect(readFormPicks("", choices).picks).toEqual(["all"]);
    expect(readFormPicks("#top", choices).picks).toEqual(["all"]);
    expect(readFormPicks("#form=", choices).picks).toEqual(["all"]);
  });
  it("names a picked form this block has too few cases of, and shows the rest", () => {
    expect(readFormPicks("#form=I-129,I-765", choices)).toEqual({ picks: ["I-765"], missing: ["I-129"] });
  });
  it("opens on every form when no picked form is held here, still naming the ones it couldn't show", () => {
    expect(readFormPicks("#form=I-129", choices)).toEqual({ picks: ["all"], missing: ["I-129"] });
  });
  it("reads a form once, however often the link repeats it", () => {
    expect(readFormPicks("#form=I-765,I-765,I-485", choices).picks).toEqual(["I-765", "I-485"]);
  });
  it("ignores a junk name rather than echoing it back", () => {
    expect(readFormPicks("#form=<script>,I-765", choices)).toEqual({ picks: ["I-765"], missing: [] });
  });
});

describe("togglePick", () => {
  it("starts a pick from every form with the form picked", () => {
    expect(togglePick(["all"], "I-485")).toEqual(["I-485"]);
  });
  it("adds a second form after the first, so the first stays first", () => {
    expect(togglePick(["I-485"], "I-765")).toEqual(["I-485", "I-765"]);
  });
  it("takes a picked form off, and goes back to every form when none is left", () => {
    expect(togglePick(["I-485", "I-765"], "I-485")).toEqual(["I-765"]);
    expect(togglePick(["I-765"], "I-765")).toEqual(["all"]);
  });
  it("goes back to every form from any pick", () => {
    expect(togglePick(["I-485", "I-765"], "all")).toEqual(["all"]);
  });
});

describe("formPicksHash", () => {
  it("puts the picks in the address, in order, and nothing for every form", () => {
    expect(formPicksHash(["I-485", "I-765"])).toBe("#form=I-485,I-765");
    expect(formPicksHash(["I-765"])).toBe("#form=I-765");
    expect(formPicksHash(["all"])).toBe("");
  });
});

describe("blockShareLineMany", () => {
  const picked = choices.filter((c) => c.key === "I-485" || c.key === "I-765");
  const line = blockShareLineMany("IOE09358", "2026-11-27", [picked[1]!, picked[0]!], { every: true });
  it("names each form's own figures, never one sum", () => {
    expect(line).toContain("I-485 (green card) cases: 400, approved 25%, waiting 75%");
    expect(line).toContain("I-765 (work permit) cases: 1,000, approved 60%, waiting 40%");
    expect(line).not.toContain("1,400");
  });
  it("keeps the picks' order and opens the page on them", () => {
    expect(line.indexOf("I-485 (green card)")).toBeLessThan(line.indexOf("I-765 (work permit)"));
    expect(line.endsWith("permtracker.app/uscis-receipt-blocks/IOE09358#form=I-485,I-765")).toBe(true);
  });
  it("says every number was checked only when it was", () => {
    expect(line).toContain("every number checked by November 27, 2026");
    expect(blockShareLineMany("IOE09358", "2026-11-27", picked, { every: false })).toContain("the cases checked by");
  });
});

describe("the I-485J card's word for its waiting cases", () => {
  // Its receipt doesn't move on USCIS's page; the decision comes on the I-485's. "Waiting" read as green cards stuck.
  it("reads 'Not updated by USCIS' in place of 'Waiting' on the I-485J", () => {
    const j = choices.find((c) => c.key === "I-485J")!;
    expect(j.mix.groups.map((g) => g.label)).toEqual(["Other outcomes", NOT_UPDATED_LABEL]);
    expect(NOT_UPDATED_LABEL).toBe("Not updated by USCIS");
  });
  it("keeps 'Waiting' on a form decided on its own receipt, and on every form together", () => {
    const i485 = choices.find((c) => c.key === "I-485")!;
    const all = choices.find((c) => c.key === "all")!;
    expect(i485.mix.groups.map((g) => g.label)).toContain("Waiting");
    expect(all.mix.groups.map((g) => g.label)).toContain("Waiting");
  });
  it("carries the word into the line people paste", () => {
    const j = choices.find((c) => c.key === "I-485J")!;
    expect(blockShareLineMany("IOE09358", "2026-11-27", [j], { every: true })).toContain("not updated by USCIS 99%");
  });
});
