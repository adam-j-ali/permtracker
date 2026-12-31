/** The chart the emails and Telegram read: employment and family lines both, and what's left when one can't be read. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const one = vi.hoisted(() => vi.fn());
vi.mock("../publicMirror", () => ({ one }));

import { readFinalActionJson } from "../road/finalActionRead";
import { finalActionCurrent } from "../road/visaFinalAction";
import { parseJsonObject } from "../readValues";

const EB = JSON.stringify({ EB2: { worldwide: "C", india: "01NOV13" } });
const FAMILY = JSON.stringify({ F2A: { worldwide: "22NOV26", mexico: "22MAY26" } });
const spouse = { caseBasis: "family", familyCategory: "F2A", countryOfBirth: "MX", i130FilingDate: "2026-02-01" };
const worker = { caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", eta9089FilingDate: "2012-06-01" };
const read = async (c: object) => finalActionCurrent(c, parseJsonObject(await readFinalActionJson()));

describe("the newest bulletin's Final Action chart", () => {
  beforeEach(() => one.mockReset());

  it("reads a family case's line as well as an employment one's", async () => {
    one.mockResolvedValue({ final_action: EB, family_final_action: FAMILY });
    expect(await read(spouse)).toBe(true);
    expect(await read({ ...spouse, i130FilingDate: "2026-06-01" })).toBe(false);
    expect(await read(worker)).toBe(true);
  });

  it("keeps the employment lines when the family chart is missing or broken, and reads nothing from none", async () => {
    one.mockResolvedValue({ final_action: EB, family_final_action: null });
    expect(await read(worker)).toBe(true);
    expect(await read(spouse)).toBeNull();
    one.mockResolvedValue({ final_action: EB, family_final_action: "{" });
    expect(await read(worker)).toBe(true);
    one.mockResolvedValue({ final_action: null, family_final_action: null });
    expect(await readFinalActionJson()).toBeNull();
  });
});
