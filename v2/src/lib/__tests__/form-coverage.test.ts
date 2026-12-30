/**
 * Every form USCIS lists is held here, or says why not (scripts/data/form_coverage.json): a form's page, its status page, its
 * filing months, the dates people share and its kind of case. A form that lacks one names the reason, and a reason left
 * behind after the thing was built fails too, so the list is never better or worse than the site.
 */
import { describe, expect, it } from "vitest";
import { FORM_TIMELINES, openForms } from "@convex/lib/formTimeline";
import { CASE_BASES } from "@convex/lib/perm/greenCard";
import { CASE_TYPES } from "@convex/lib/perm/workVisa";
import { FORM_PAGES } from "@/lib/uscisForms";
import { TRACKER_FORMS } from "@/lib/uscisFormFaces";
import coverage from "../../../scripts/data/form_coverage.json";
import otherForms from "../../../scripts/data/other_forms.json";
import monthForms from "../../../scripts/data/month_forms.json";
import reported from "../../../scripts/data/reported_steps.json";

type Need = "page" | "tracker" | "month" | "shared" | "account";
interface Row { case?: string; account?: string[]; gaps?: Partial<Record<Need, string>> }
const FORMS = coverage.forms as Record<string, Row>;
const WHY = Object.keys(coverage.why);
const KINDS: ReadonlySet<string> = new Set<string>([...CASE_BASES, ...CASE_TYPES]);

/** A supplement is written "I-485J" in the data and "I-485 Supplement J" on USCIS's page; an I-589 is shared as an asylum case. */
const SAID: Readonly<Record<string, string>> = { "I-485J": "I-485 Supplement J" };
const named = (form: string) => SAID[form] ?? form;
const HAVE: Readonly<Record<Exclude<Need, "account">, ReadonlySet<string>>> = {
  page: new Set(FORM_PAGES.map((p) => p.form)),
  tracker: new Set(TRACKER_FORMS),
  month: new Set(monthForms.forms.map((f) => f.form)),
  shared: new Set([...reported.steps.map((s) => named(s.form)), ...openForms().map((f) => f.form), "I-589"]),
};
/** A form kept as a case of its own under the "other" kind: nobody lists it in the form's row. */
const OTHER_CASES: ReadonlySet<string> = new Set(otherForms.forms.map((f) => f.form));

/** What's wrong with one form's row, one line each. */
function faults(form: string, row: Row): string[] {
  if (row.case) return WHY.includes(row.case) && !row.gaps && !row.account ? [] : [`${form}: "case" stands alone, with a reason from "why"`];
  const out = (row.account ?? []).filter((k) => !KINDS.has(k)).map((k) => `${form}: no kind of case is called ${k}`);
  for (const need of [...Object.keys(HAVE), "account"] as Need[]) {
    const have = need === "account" ? Boolean(row.account?.length) || OTHER_CASES.has(form) : HAVE[need].has(form);
    const reason = row.gaps?.[need];
    if (!have && !reason) out.push(`${form}: no ${need}, and no reason why`);
    if (have && reason) out.push(`${form}: has its ${need} now, so "${reason}" comes out of its gaps`);
    if (reason && !WHY.includes(reason)) out.push(`${form}: "${reason}" is no reason in "why"`);
  }
  return out;
}

describe("every form USCIS lists", () => {
  it("has each thing the site offers a form, or a reason it doesn't", () => {
    expect(Object.entries(FORMS).flatMap(([form, row]) => faults(form, row))).toEqual([]);
  });

  it("includes every form the site itself has", () => {
    // The fee schedule and State's and DOL's forms have pages of their own kind; these lists hold USCIS's forms alone.
    // Every form with a timeline of its own, switched on or not: its row is held, and its "shared" gap closes with its switch.
    const ours = new Set([...[...Object.values(HAVE)].flatMap((s) => [...s]), ...FORM_TIMELINES.map((f) => f.form)].filter((f) => /^[IGN]-/.test(f)));
    expect([...ours].filter((f) => !FORMS[f])).toEqual([]);
  });

  it("notices a form with nothing said, and a reason that's out of date", () => {
    expect(faults("I-999", {})).toHaveLength(5);
    expect(faults("I-485", { account: ["employment"], gaps: { page: "next" } })).toEqual(['I-485: has its page now, so "next" comes out of its gaps']);
  });
});
