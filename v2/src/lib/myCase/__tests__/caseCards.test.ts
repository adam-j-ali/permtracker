import { describe, expect, it } from "vitest";

import { pictureWords } from "@/lib/pictureFrame";

import { cardKeyAt, caseCards } from "../caseCards";
import { casesWords, layoutCasesPicture, PICTURE_ROWS } from "../casesPicture";

const TODAY = "2026-12-22";
const CASE = {
  _id: "c1",
  roadName: "Priya's road",
  employerName: "Acme Robotics Inc",
  beneficiaryIdentifier: "Priya Raman",
  eta9089CaseNumber: "G-300-26224-164638",
  eta9089FilingDate: "2025-01-10",
  eta9089CertificationDate: "2026-02-10",
  i485FilingDate: "2026-08-12",
  i485ReceiptNumber: "IOE0000000011",
  eadFilingDate: "2026-08-12",
  eadReceiptNumber: "IOE0000000012",
  eadApprovalDate: "2026-11-23",
};
const read = (group: string, status: string) =>
  new Map([["IOE0000000011", { status, group, checkedAt: Date.parse("2026-12-21T18:00:00Z"), changedAt: Date.parse("2026-12-10T18:00:00Z"), notFound: false }]]);

describe("a person's cases, a line per form", () => {
  it("puts what's waiting first and counts to today or to the decision", () => {
    expect(caseCards([CASE], TODAY).map((c) => [c.form, c.status, c.tone, c.days])).toEqual([
      ["I-485", "Waiting", "waiting", 132],
      ["I-765", "Approved", "good", 103],
      ["PERM", "Certified", "good", 396],
    ]);
  });

  it("lists the person's own before their family's, and a main form before what's filed beside it", () => {
    const all = { i485FilingDate: "2026-03-02", eadFilingDate: "2026-03-02", apFilingDate: "2026-04-02" };
    const cards = caseCards([{ _id: "sp", householdRole: "spouse", ...all }, { _id: "own", ...all, i140FilingDate: "2015-01-05", i140ApprovalDate: "2015-06-01" }], TODAY);
    expect(cards.map((c) => `${c.whose} ${c.form}`)).toEqual([
      "own I-485", "own I-131", "own I-765", "spouse I-485", "spouse I-131", "spouse I-765", "own I-140",
    ]);
  });

  it("finds the row an estimate is about: the step's own filing, or the decision under a biometrics step", () => {
    const keys = (c: Record<string, unknown> & { _id: string }) => caseCards([c], TODAY).map((x) => x.key);
    const perm = { _id: "p", caseBasis: "employment", eta9089FilingDate: "2026-04-14" };
    expect(keys(perm)).toContain(cardKeyAt(perm, "perm"));
    const tps = { _id: "t", caseBasis: "tps", i821FilingDate: "2026-04-14", eadFilingDate: "2026-04-14" };
    expect(cardKeyAt(tps, "tpsBiometrics")).toBe("t-i821FilingDate");
    expect(cardKeyAt(tps, "tpsWorkPermit")).toBe("t-eadFilingDate");
    expect(cardKeyAt(perm, "recruitment")).toBeNull();
  });

  it("says USCIS's newer status, and never dates a decision by the day a check first saw it", () => {
    const waiting = caseCards([CASE], TODAY, read("waiting", "Interview Was Scheduled"))[0]!;
    expect([waiting.status, waiting.tone, waiting.statusOn, waiting.decided]).toEqual(["Interview Was Scheduled", "waiting", "2026-12-10", null]);
    const approved = caseCards([CASE], TODAY, read("approved", "Case Was Approved")).find((c) => c.form === "I-485")!;
    expect([approved.status, approved.tone, approved.decided, approved.days]).toEqual(["Approved", "good", null, null]);
    const gone = caseCards([CASE], TODAY, read("withdrawn", "Withdrawal Acknowledgement Notice Was Sent")).find((c) => c.form === "I-485")!;
    expect([gone.status, gone.tone]).toEqual(["Withdrawal Acknowledgement Notice Was Sent", "ended"]);
  });

  it("holds every kind of case, each under its own form", () => {
    const kinds = [
      { _id: "a", caseBasis: "asylum", i589FilingDate: "2026-07-28" },
      { _id: "b", caseBasis: "asylum", i589FilingDate: "2025-07-28", asylumDecisionDate: "2026-07-28" },
      { _id: "c", ebCategory: "EB-5", i140FilingDate: "2026-07-01" },
      { _id: "d", caseType: "h2b", h2ApplicationDate: "2026-06-01" },
      { _id: "e", caseType: "cw1", h2PetitionFilingDate: "2026-05-01" },
    ];
    expect(caseCards(kinds, TODAY).map((c) => [c.form, c.status, c.tone, c.days])).toEqual([
      ["I-589", "Waiting", "waiting", 147],
      ["I-526", "Waiting", "waiting", 174],
      ["ETA 9142", "Waiting", "waiting", 204],
      ["I-129CW", "Waiting", "waiting", 235],
      // The day alone doesn't say which way it went, so the card doesn't either.
      ["I-589", "Decided", "ended", 365],
    ]);
  });

  it("ends an asylum claim on a judge's day, never saying which way, and keeps a referred one waiting", () => {
    const claim = (more: object) => caseCards([{ _id: "a", caseBasis: "asylum", i589FilingDate: "2025-07-28", ...more }], TODAY).map((c) => [c.status, c.decided]);
    expect(claim({ asylumJudgeDecisionDate: "2026-07-28", judgeOutcome: "removal" })).toEqual([["Decided", "2026-07-28"]]);
    expect(claim({ asylumDecisionDate: "2026-01-05", asylumOfficeOutcome: "referred" })).toEqual([["Waiting", null]]);
  });

  it("leaves out the sample, a duplicate, and a filing dated ahead", () => {
    expect(caseCards([{ ...CASE, isSample: true }, { ...CASE, duplicateOf: "x" }, { _id: "c2", i140FilingDate: "2027-01-05" }], TODAY)).toEqual([]);
  });

  it("lists a DOL filing held only by its number, and ends one by DOL's status or the filing after it", () => {
    const dol = (c: object) => caseCards([{ _id: "c4", ...c }], TODAY).filter((x) => x.form === "PWD" || x.form === "PERM").map((x) => [x.form, x.status, x.tone, x.days]);
    expect(dol({ caseNumber: "P-100-26005-123456" })).toEqual([["PWD", "Waiting", "waiting", null]]);
    expect(dol({ caseNumber: "G-100-26142-123456" })).toEqual([["PERM", "Waiting", "waiting", null]]);
    expect(dol({ caseNumber: "ACME-14" })).toEqual([]);
    const filed = { caseNumber: "G-100-26142-123456", eta9089FilingDate: "2026-05-22" };
    expect(dol({ ...filed, liveStatus: "ANALYST REVIEW" })).toEqual([["PERM", "Waiting", "waiting", 214]]);
    expect(dol({ ...filed, liveStatus: "CERTIFIED" })).toEqual([["PERM", "Certified", "good", null]]);
    expect(dol({ ...filed, liveStatus: "WITHDRAWN" })).toEqual([["PERM", "Withdrawn", "ended", null]]);
    expect(dol({ ...filed, i140ReceiptNumber: "IOE0000000013" })).toEqual([["PERM", "Certified", "good", null]]);
    expect(dol({ pwdFilingDate: "2026-01-05", ...filed })).toEqual([["PERM", "Waiting", "waiting", 214], ["PWD", "Issued", "good", null]]);
    expect(dol({ pwdFilingDate: "2026-01-05", eta9089FilingDate: "2027-02-01" })).toEqual([["PWD", "Waiting", "waiting", 351]]);
  });

  it("says a PERM denial only while it stands", () => {
    const denied = { _id: "c3", eta9089FilingDate: "2025-01-10", eta9089DenialDate: "2026-06-01" };
    expect(caseCards([denied], TODAY)[0]!.status).toBe("Denied");
    expect(caseCards([{ ...denied, eta9089ReconsiderationDate: "2026-06-20" }], TODAY)[0]!.status).toBe("Waiting");
  });
});

describe("a form with only its receipt number, and the account's own code", () => {
  const bare = { _id: "c4", i485ReceiptNumber: "IOE0000000011" };
  const updates = new Map([["IOE0000000011", { code: "FTA1", on: "2026-12-03" }]]);

  it("lists it without days, and says the code with its day or how long ago", () => {
    const [card] = caseCards([bare], TODAY, new Map(), updates);
    expect([card!.form, card!.status, card!.days]).toEqual(["I-485", "Waiting", null]);
    expect(casesWords([card!], TODAY, { dates: true })).toContain("I-485 (Green card): Waiting. FTA1 on Dec 3, 2026");
    expect(casesWords([card!], TODAY, { dates: false })).toContain("I-485 (Green card): Waiting. FTA1, 19 days ago");
  });

  it("drops the code once the case is decided", () => {
    expect(caseCards([{ ...bare, i485FilingDate: "2026-06-01", i485ApprovalDate: "2026-12-10" }], TODAY, new Map(), updates)[0]!.update).toBeNull();
  });
});

describe("the picture of all of them", () => {
  it("never carries a name, a number or an employer, and always the site's name", () => {
    const cards = caseCards([CASE, { ...CASE, _id: "c2", householdRole: "spouse" }], TODAY);
    for (const dates of [true, false]) {
      const words = `${pictureWords(layoutCasesPicture(cards, TODAY, { dates }))} ${casesWords(cards, TODAY, { dates })}`;
      expect(words).not.toMatch(/Priya|Raman|Acme|IOE|G-300|\d{7}/);
      expect(words).toContain("permtracker.app");
      expect(words).toContain("Spouse's I-485");
    }
  });

  it("holds no filing or decision day with exact dates off", () => {
    const words = casesWords(caseCards([CASE], TODAY), TODAY, { dates: false });
    expect(words).toContain("I-485 (Green card): Waiting. 132 days so far");
    expect(words.split("\n").slice(1).join("\n")).not.toMatch(/2025|2026/);
  });

  it("counts what doesn't fit", () => {
    const many = Array.from({ length: PICTURE_ROWS + 3 }, (_, i) => ({ _id: `c${i}`, i140FilingDate: "2026-01-05" }));
    expect(pictureWords(layoutCasesPicture(caseCards(many, TODAY), TODAY, { dates: true }))).toContain("and 3 more");
  });
});
