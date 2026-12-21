import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { waitingChecklist, type WaitingChecklistItem } from "../waitingChecklist";

/**
 * "Getting started" for someone waiting on their own green card fits their road (the one case marked as theirs,
 * caseRoadOf): a PERM case or a wage request only where the road has a labor certification, a USCIS receipt only ever
 * "if you have one" (or a filing day in its place), and the road's own form named (the I-130 for a family case, the
 * I-589 for asylum, the I-140 for a job or a self-petition). Each step is something the app does today.
 */

const SAMPLE = { _id: "sample", _creationTime: 1, isSample: true, caseStatus: "recruitment", caseBasis: "employment" };
const road = (fields: Record<string, unknown>) => ({ _id: "road", _creationTime: 2, ownRoad: true as const, ...fields });

const ROADS = {
  employment: road({ caseBasis: "employment", ebCategory: "EB-3", caseStatus: "pwd" }),
  "self-petition (NIW)": road({ caseBasis: "employment", ebCategory: "EB-2-NIW", caseStatus: "i140" }),
  "self-petition (EB-1A)": road({ caseBasis: "employment", ebCategory: "EB-1A", caseStatus: "i140" }),
  family: road({ caseBasis: "family", caseStatus: "i130" }),
  asylum: road({ caseBasis: "asylum", caseStatus: "i485" }),
} as const;
type RoadName = keyof typeof ROADS;
const NO_PERM_ROADS: RoadName[] = ["self-petition (NIW)", "self-petition (EB-1A)", "family", "asylum"];

const listFor = (c: Record<string, unknown> | null, more: { receipts?: number; alerts?: number } = {}) =>
  waitingChecklist({ cases: c ? [SAMPLE, c] : [SAMPLE], receipts: more.receipts ?? 0, alerts: more.alerts ?? 0 });
const words = (i: WaitingChecklistItem) => `${i.label} ${i.description}`;
const byId = (items: WaitingChecklistItem[], id: string) => items.find((i) => i.id === id);

describe("waitingChecklist: each road's own steps", () => {
  it.each(NO_PERM_ROADS)("never asks for a PERM case or a wage request on a %s road", (name) => {
    for (const item of listFor(ROADS[name])) expect(words(item)).not.toMatch(/\bPERM\b|wage request|\bDOL\b/i);
  });

  it("keeps the PERM case on a road with a labor certification, and DOL in its alerts", () => {
    const items = listFor(ROADS.employment);
    expect(items.map((i) => i.label)).toEqual(["Add your green card category", "Add your PERM case", "Add your I-140", "Turn on alerts"]);
    expect(byId(items, "turn_on_alerts")!.description).toMatch(/DOL or USCIS/);
  });

  it.each(Object.keys(ROADS) as RoadName[])("asks for a USCIS receipt on a %s road only if the person has one", (name) => {
    for (const item of listFor(ROADS[name])) {
      if (/receipt/i.test(words(item))) expect(words(item)).toMatch(/if you have one/i);
    }
  });

  it("names the road's own form", () => {
    const forms = (c: Record<string, unknown>) => listFor(c).map(words).join(" ").match(/\bI-\d+\b/g) ?? [];
    expect(new Set(forms(ROADS.employment))).toEqual(new Set(["I-140"]));
    expect(new Set(forms(ROADS["self-petition (NIW)"]))).toEqual(new Set(["I-140"]));
    expect(new Set(forms(ROADS["self-petition (EB-1A)"]))).toEqual(new Set(["I-140"]));
    expect(new Set(forms(ROADS.family))).toEqual(new Set(["I-130"]));
    expect(new Set(forms(ROADS.asylum))).toEqual(new Set(["I-589"]));
    // An EB-4's petition is the I-360 and an EB-5's the I-526 (petitionFormOf).
    expect(new Set(forms(road({ caseBasis: "employment", ebCategory: "EB-5", caseStatus: "i140" })))).toEqual(new Set(["I-526"]));
    expect(new Set(forms(road({ caseBasis: "employment", ebCategory: "EB-4", caseStatus: "i140" })))).toEqual(new Set(["I-360"]));
  });

  it("gives asylum its interview reminder in place of alerts it can't have", () => {
    const items = listFor(ROADS.asylum);
    expect(items.map((i) => i.label)).toEqual(["Add your I-589", "Add your interview date once it's set"]);
    expect(byId(items, "turn_on_alerts")).toBeUndefined();
  });

  it("gives a family road its I-130 and its alerts", () => {
    expect(listFor(ROADS.family).map((i) => i.label)).toEqual(["Add your I-130", "Turn on alerts"]);
  });

  it("asks a job road with no category yet for the category, and holds back the PERM case until the road has one", () => {
    const unknown = road({ caseBasis: "employment", caseStatus: "pwd" });
    const items = listFor(unknown);
    expect(items.map((i) => i.label)).toEqual(["Add your green card category", "Add your I-140", "Turn on alerts"]);
    for (const item of items) expect(words(item)).not.toMatch(/\bPERM\b|wage request|\bDOL\b/i);
    // A road saved before the category existed, with its PERM case in, is a PERM road.
    const legacy = listFor(road({ caseBasis: "employment", caseStatus: "eta9089", caseNumber: "G-100-26059-671463" }));
    expect(byId(legacy, "add_perm_case")).toMatchObject({ done: true });
  });

  it("starts someone with no road yet from any number or the dates they know, never a PERM case", () => {
    const items = listFor(null);
    expect(items.map((i) => i.label)).toEqual(["Add your case", "Turn on alerts"]);
    expect(byId(items, "add_case")).toMatchObject({ href: "/dashboard#add-receipt", done: false });
    for (const item of items) expect(words(item)).not.toMatch(/\bPERM\b|wage request/i);
  });

  it("reads the person's own road, never the sample or a household member's case", () => {
    const spouse = { _id: "spouse", _creationTime: 3, householdRole: "spouse", caseBasis: "employment", ebCategory: "EB-3", caseStatus: "pwd" };
    const items = waitingChecklist({ cases: [SAMPLE, ROADS.family, spouse], receipts: 0, alerts: 0 });
    expect(items.map((i) => i.label)).toEqual(["Add your I-130", "Turn on alerts"]);
  });

  it("links each step to a real page: the road's own page, the box on the home, or Settings", () => {
    const app = path.resolve(__dirname, "../../../app/(authenticated)");
    for (const c of [...Object.values(ROADS), null]) {
      for (const item of listFor(c)) {
        expect(item.href).toMatch(/^\/(cases\/road|dashboard#add-receipt|settings\?tab=notifications)$/);
        expect(existsSync(path.join(app, item.href.slice(1).split(/[/#?]/)[0]!))).toBe(true);
      }
    }
  });
});

describe("waitingChecklist: ticked by what the account holds", () => {
  it("ticks the petition by its receipt, its filing day or a receipt the account holds or follows", () => {
    const petition = (c: Record<string, unknown>, receipts = 0) => byId(listFor(c, { receipts }), "add_petition")!.done;
    expect(petition(ROADS.family)).toBe(false);
    expect(petition({ ...ROADS.family, i130ReceiptNumber: "IOE0000000000" })).toBe(true);
    expect(petition({ ...ROADS.family, i130FilingDate: "2026-01-05" })).toBe(true);
    expect(petition(ROADS["self-petition (NIW)"], 1)).toBe(true);
    expect(petition({ ...ROADS.asylum, i589FilingDate: "2026-01-05" })).toBe(true);
    expect(petition(ROADS.asylum)).toBe(false);
  });

  it("ticks the PERM case by its number, the wage request's or either one's filing day", () => {
    const perm = (more: Record<string, unknown>) => byId(listFor({ ...ROADS.employment, ...more }), "add_perm_case")!.done;
    expect(perm({})).toBe(false);
    expect(perm({ caseNumber: "G-100-26059-671463" })).toBe(true);
    expect(perm({ pwdCaseNumber: "P-100-26152-966538" })).toBe(true);
    expect(perm({ pwdFilingDate: "2026-01-05" })).toBe(true);
  });

  it("ticks the category, the alerts and the asylum interview from the account", () => {
    expect(byId(listFor(ROADS.employment), "add_category")!.done).toBe(true);
    expect(byId(listFor(ROADS.family, { alerts: 1 }), "turn_on_alerts")!.done).toBe(true);
    expect(byId(listFor(ROADS.family), "turn_on_alerts")!.done).toBe(false);
    expect(byId(listFor({ ...ROADS.asylum, asylumInterviewDate: "2027-02-01" }), "add_interview")!.done).toBe(true);
    expect(byId(listFor(null, { receipts: 1 }), "add_case")!.done).toBe(true);
  });
});
