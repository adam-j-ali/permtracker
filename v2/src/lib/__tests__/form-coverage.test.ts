/**
 * Every form USCIS lists is held here, or says why not (scripts/data/form_coverage.json): a form's page, its status page, its
 * filing months, the dates people share and its kind of case. A form that lacks one names the reason, and a reason left
 * behind after the thing was built fails too, so the list is never better or worse than the site.
 *
 * The account side is held by the same list (`account`): every kind of case against every figure its page can show. A
 * "yes" is worked out from the rule the page draws by, and the page must still hold the part; anything else names why.
 * So a new kind of case, visa class or form can't join without a decision in each column.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import { FORM_TIMELINES, openForms } from "@convex/lib/formTimeline";
import { CASE_BASES } from "@convex/lib/perm/greenCard";
import { CASE_TYPES } from "@convex/lib/perm/workVisa";
import { receiptsOfCase } from "@convex/lib/caseReceipts";
import { formOfStep } from "@/lib/caseRoadView";
import { myCaseRoad } from "@/lib/myCase/road";
import { hasPeerTrack, type PeerStep } from "@/lib/stepPeers";
import { workPermitCode } from "@/lib/workPermitCategory";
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

type Column = "receipt" | "estimate" | "office" | "categories" | "peers" | "ahead";
const ACCOUNT = coverage.account;
const COLUMNS = Object.keys(ACCOUNT.columns) as Column[];
const ACCOUNT_KINDS = ACCOUNT.kinds as Record<string, Partial<Record<Column, string>>>;
const ALL_KINDS: readonly string[] = [...new Set<string>([...CASE_BASES, ...CASE_TYPES])].filter((k) => k !== "green-card");

/** A case of a kind with every filing a road can hold in, and nothing decided. */
function filedCase(kind: string): Record<string, unknown> {
  const filed = "2026-03-02";
  const days = ["pwdFilingDate", "eta9089FilingDate", "i130FilingDate", "i140FilingDate", "i485FilingDate", "i589FilingDate", "i821FilingDate", "i821dFilingDate", "n400FilingDate", "o1FilingDate", "optFilingDate", "i751FilingDate", "h4FilingDate", "k1FilingDate", "eadFilingDate", "apFilingDate", "otherFilingDate"];
  const numbers = ["pwdCaseNumber", "caseNumber", "i130ReceiptNumber", "i140ReceiptNumber", "i485ReceiptNumber", "i589ReceiptNumber", "i821ReceiptNumber", "i821dReceiptNumber", "n400ReceiptNumber", "o1ReceiptNumber", "optReceiptNumber", "i751ReceiptNumber", "h4ReceiptNumber", "k1ReceiptNumber", "otherReceiptNumber", "eadReceiptNumber", "apReceiptNumber", "h1bReceiptNumber", "h2ReceiptNumber"];
  return {
    caseBasis: kind, ebCategory: "EB-2", familyCategory: "F2A", otherForm: "i90", greenCardPath: "adjustment",
    ...Object.fromEntries(days.map((d) => [d, filed])),
    ...Object.fromEntries(numbers.map((n, i) => [n, `IOE${String(i).padStart(10, "0")}`])),
  };
}

/** The work visas WorkVisaOverview gives a wait note, which draws the petition form's shares. */
const WITH_WAIT_NOTE: ReadonlySet<string> = new Set(["h1b", "h2a", "h2b", "cw1"]);

/** What a kind's page draws, from the rules it draws by. A kind nobody built (a work visa aside) draws nothing. */
function accountHave(kind: string): Partial<Record<Column, boolean>> {
  if (!ALL_KINDS.includes(kind)) return {};
  const c = filedCase(kind);
  if ((CASE_TYPES as readonly string[]).includes(kind)) {
    // A work visa's page: its receipt, and the wait note with the form's shares. No road, office, category or line.
    // H-1B alone has people's reported pace in its note.
    return { receipt: receiptsOfCase(c).length > 0, estimate: WITH_WAIT_NOTE.has(kind), peers: kind === "h1b" };
  }
  const steps = myCaseRoad(c).steps;
  const keys = steps.map((s) => s.key);
  const stepOf = (key: string) => (key === "adjustment" ? "ead" : key);
  return {
    receipt: steps.some((s) => s.numbers.some((n) => /ReceiptNumber$/.test(n.field))),
    estimate: keys.some((k) => k === "adjustment" || formOfStep(c, k as never) !== null),
    office: steps.some((s) => s.numbers.some((n) => n.field === "i485FieldOffice")),
    categories: keys.some((k) => workPermitCode(c, stepOf(k)) !== null),
    peers: keys.some((k) => hasPeerTrack((k === "petition" || k === "i140" || k === "i130" ? "petition" : k) as PeerStep, c as never)),
    ahead: keys.some((k) => k === "line" || formOfStep(c, k as never) === "N-400"),
  };
}

/** What's wrong with one kind's row, one line each. */
function accountFaults(kind: string, row: Partial<Record<Column, string>> | undefined): string[] {
  // A kind with no row has decided nothing, whatever the page would draw for it by default.
  if (!row) return COLUMNS.map((col) => `${kind}: no ${col}, and no decision`);
  const have = accountHave(kind);
  return COLUMNS.flatMap((col) => {
    const reason = row?.[col];
    if (have[col] && reason) return [`${kind}: shows ${col} now, so "${reason}" comes out`];
    if (!have[col] && !reason) return [`${kind}: no ${col}, and no reason why`];
    return reason && !(reason in ACCOUNT.why) ? [`${kind}: "${reason}" is no reason in account "why"`] : [];
  });
}

describe("every kind of case against every figure its page can show", () => {
  it("shows each one, or says why not", () => {
    expect(ALL_KINDS.flatMap((k) => accountFaults(k, ACCOUNT_KINDS[k]))).toEqual([]);
    expect(Object.keys(ACCOUNT_KINDS).filter((k) => !ALL_KINDS.includes(k))).toEqual([]);
  });

  it("is still drawn by the case's page", () => {
    const gone = Object.entries(ACCOUNT.drawnBy).flatMap(([col, parts]) =>
      (parts as string[]).filter((p) => {
        const [file, marker] = p.split(" ");
        return !readFileSync(join(process.cwd(), "src/components/cases/detail", file!), "utf8").includes(marker!);
      }).map((p) => `${col}: ${p}`),
    );
    expect(gone).toEqual([]);
    expect(Object.keys(ACCOUNT.drawnBy).sort()).toEqual([...COLUMNS].sort());
  });

  it("names why for every form and visa class USCIS posts no time for", () => {
    const unposted = [
      ...otherForms.forms.filter((f) => !("posted" in f) && !("classes" in f)).map((f) => f.id),
      ...Object.entries(otherForms.classes).flatMap(([form, list]) => list.filter((c) => !("posted" in c) && !("as" in c)).map((c) => `${form}:${c.id}`)),
    ];
    expect(Object.keys(ACCOUNT.unposted).sort()).toEqual(unposted.sort());
    expect(Object.values(ACCOUNT.unposted).filter((r) => !(r in ACCOUNT.why))).toEqual([]);
  });

  it("names every column a new kind of case is missing", () => {
    expect(accountFaults("zzz", undefined)).toHaveLength(COLUMNS.length);
  });
});
