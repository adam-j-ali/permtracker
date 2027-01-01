import { describe, expect, it } from "vitest";

import { I485_KINDS_LINE } from "@/lib/i485Kinds";
import { petitionPostedKey, petitionPostedRow } from "@/lib/caseInquiry";

import { h1bFollowKey } from "@convex/lib/h1bFollow";

import { buildGreenCardHome, homeAlertsFrom, mainCaseOf, type HomeReceiptInput } from "../build";
import type { ReceiptFigures } from "@/lib/myReceipts";
import { stepAt } from "@/lib/caseRoadView";
import { EXAMPLE_ONLINE_RECEIPT, EXAMPLE_RECEIPTS } from "@/lib/uscis/exampleReceipts";

const TODAY = "2026-12-08";
const I140 = EXAMPLE_ONLINE_RECEIPT;
const I485 = EXAMPLE_RECEIPTS[3];
const I765 = EXAMPLE_RECEIPTS[2];

const permCase = {
  _id: "case1",
  caseStatus: "i140" as const,
  caseNumber: "G-100-00000-000000",
  caseBasis: "employment" as const,
  ebCategory: "EB-2",
  pwdFilingDate: "2025-01-10",
  pwdDeterminationDate: "2025-05-01",
  eta9089FilingDate: "2025-09-01",
  eta9089CertificationDate: "2026-08-20",
  i140FilingDate: "2026-09-15",
};

const receipt = (r: string, form: string, watch: HomeReceiptInput["watch"] = null): HomeReceiptInput => ({ receipt: r, form, watch });
const watched = { state: "on", status: "Case Was Received", group: "waiting", checkedAt: Date.parse("2026-12-08T12:00:00Z"), changedAt: Date.parse("2026-09-20T12:00:00Z"), notFound: false };

const figure = (r: string, form: string): ReceiptFigures => ({
  receipt: r,
  form,
  seen: null,
  block: null,
  reached: {
    form,
    name: form,
    asOf: "2026-12-08",
    reached: { month: "2026-08", counted: 22823, decided: 0.5, low: 0.5, high: 0.5 } as never,
    next: null,
    blocks: null,
  },
});

describe("the green card home, from what the account holds", () => {
  it("is nothing for an account with no case and no receipt (the add box alone shows)", () => {
    expect(buildGreenCardHome({ cases: [], receipts: [], figures: {}, alerts: [], today: TODAY })).toBeNull();
  });

  it("says the day an I-485 can go in once the bulletin's step is done, and why, on a family road", () => {
    const reading = { priorityDate: "2025-01-10", latest: { kind: "current" as const }, bulletinMonth: "2026-12", isCurrent: true };
    const spouse = { _id: "fam", caseStatus: "i130" as const, caseBasis: "family" as const, familyCategory: "F2A" as const, countryOfBirth: "IN", i130FilingDate: "2025-01-10", i130ApprovalDate: "2026-11-20" };
    const home = (more: object) => buildGreenCardHome({ cases: [{ ...spouse, ...more }], receipts: [], figures: {}, alerts: [], plan: null, today: TODAY })!;
    const open = home({ visaCurrent: true, visaFinalAction: reading, i485OpensOn: TODAY });
    expect(stepAt(open.road)?.id).toBe("i485");
    expect(open.doNow?.label).toBe("If you're in the United States, you can file your I-485 now");
    expect(open.nowLine).toBe("Your priority date is current in the December 2026 bulletin.");
    const relative = home({ familyCategory: "IR" });
    expect(relative.doNow?.label).toBe("If you're in the United States, you can file your I-485 now");
    expect(relative.nowLine).toMatch(/^A visa number is always available to an immediate relative/);
    expect(home({ visaCurrent: false, visaFinalAction: { ...reading, isCurrent: false }, i485OpensOn: null }).doNow).toBeNull();
    expect(home({ visaCurrent: true, visaFinalAction: reading, i485OpensOn: TODAY, i485FilingDate: "2026-12-01" }).doNow).toBeNull();
  });

  it("says a DOL number emails only while its follow is on or the account emails case updates", () => {
    // Dec 20 2026: a number whose follow was turned off still said "You get an email when it changes".
    const alertOf = (caseMail: Parameters<typeof buildGreenCardHome>[0]["caseMail"]) =>
      buildGreenCardHome({ cases: [permCase], receipts: [], figures: {}, alerts: [], caseMail, today: TODAY })!.numbers[0]!.alert;
    const follow = (confirmed: boolean, active: boolean) => [{ caseNumber: "G-100-00000-000000", confirmed, active }];
    expect(alertOf({ follows: follow(true, true), statusEmails: false })).toBe("on");
    expect(alertOf({ follows: follow(false, true), statusEmails: false })).toBe("pending");
    expect(alertOf({ follows: follow(true, false), statusEmails: false })).toBe("off");
    expect(alertOf({ follows: [], statusEmails: true })).toBe("on");
    expect(alertOf({ follows: [], statusEmails: false })).toBe("off");
  });

  it("lists a saved case's own emails under the alerts, once, so the list never says nothing beside a number that emails", () => {
    const labels = (caseMail: Parameters<typeof buildGreenCardHome>[0]["caseMail"], follows: string[] = []) =>
      buildGreenCardHome({ cases: [permCase], receipts: [], figures: {}, alerts: follows.map((label) => ({ label, email: true, phone: false, telegram: false, href: "/" })), caseMail, today: TODAY })!.alerts.map((a) => a.label);
    expect(labels({ follows: [], statusEmails: true })).toEqual(["PERM case G-100-00000-000000"]);
    expect(labels({ follows: [], statusEmails: false })).toEqual([]);
    expect(labels({ follows: [{ caseNumber: "G-100-00000-000000", confirmed: true, active: true }], statusEmails: true }, ["PERM case G-100-00000-000000"])).toHaveLength(1);
  });

  it("draws the road from the saved case, opens on its step and how long it's been there, and lists its numbers", () => {
    const h = buildGreenCardHome({ cases: [permCase], receipts: [receipt(I140, "I-140", watched)], figures: { [I140]: figure(I140, "I-140") }, alerts: [], today: TODAY })!;
    expect(h.road.find((s) => s.state === "now")?.id).toBe("i140");
    expect(h.now).toEqual({ stepName: "the I-140", days: 84 });
    expect(h.numbers.map((n) => [n.kind, n.form, n.number])).toEqual([
      ["case", "PERM", "G-100-00000-000000"],
      ["receipt", "I-140", I140],
    ]);
    const r = h.numbers[1]!;
    expect(r).toMatchObject({ status: "Case Was Received", grp: "waiting", since: "2026-09-20", alert: "on" });
    expect(r.insight).toBe("USCIS has decided at least half the I-140s filed through August 2026 (50%, premium cases included).");
    expect(h.next.map((s) => s.label).slice(0, 2)).toEqual(["Visa availability", "I-485 or consular processing"]);
  });

  it("says a pending asylum case's next step is its interview, then its decision, and the I-485 only after", () => {
    const next = (facts: object) =>
      buildGreenCardHome({ cases: [{ _id: "a1", caseStatus: "i485" as const, caseBasis: "asylum" as const, i589FilingDate: "2025-01-10", ...facts }], receipts: [], figures: {}, alerts: [], today: TODAY })!.next.map((s) => s.label);
    expect(next({})).toEqual(["Asylum interview", "I-485", "Green card"]);
    expect(next({ asylumInterviewDate: TODAY })[0]).toBe("Asylum interview");
    expect(next({ asylumInterviewDate: "2026-12-07" })).toEqual(["Asylum decision", "I-485", "Green card"]);
    expect(next({ asylumInterviewDate: "2026-10-01", asylumDecisionDate: "2026-11-01", asylumOfficeOutcome: "referred" })[0]).toBe("Immigration judge's decision");
    expect(next({ immigrationCourt: "newark" })[0]).toBe("Immigration judge's decision");
    // Decided: the I-485 is where the person is, so only the card is ahead. Denied: nothing is.
    expect(next({ asylumDecisionDate: "2026-11-01", asylumOfficeOutcome: "granted" })).toEqual(["Green card"]);
    expect(next({ asylumDecisionDate: "2026-11-01", asylumOfficeOutcome: "denied" })).toEqual([]);
  });

  it("leaves a sample case out, and gives an account with receipts alone the road at its furthest form", () => {
    const h = buildGreenCardHome({
      cases: [{ ...permCase, _id: "s", isSample: true }],
      receipts: [receipt(I765, "I-765"), receipt(I485, "I-485")],
      figures: {},
      alerts: [],
      today: TODAY,
    })!;
    expect(h.numbers.every((n) => n.kind === "receipt")).toBe(true);
    expect(stepAt(h.road)?.id).toBe("i485");
    expect(h.now.days).toBeNull();
    expect(h.numbers.map((n) => n.alert)).toEqual(["off", "off"]);
    expect(h.sample).toBe(false);
  });

  /**
   * Dec 8 2026: a new account holds only the sample case setup gives it, and the home showed nothing at all, so the
   * person waiting on their own case opened on the case manager's parts below it.
   */
  it("gives an account holding only the sample case that case's road, marked as a sample, with nothing listed as theirs", () => {
    const sample = {
      _id: "s",
      isSample: true,
      caseStatus: "recruitment" as const,
      pwdCaseNumber: "P-100-00000-000000",
      pwdFilingDate: "2026-08-10",
      pwdDeterminationDate: "2026-10-24",
      jobOrderStartDate: "2026-10-29",
      sundayAdFirstDate: "2026-11-08",
      noticeOfFilingStartDate: "2026-11-18",
    };
    const alerts = [{ label: "Receipt block IOE09", email: true, phone: false, telegram: false, href: "/settings?tab=notifications" }];
    const h = buildGreenCardHome({ cases: [sample], receipts: [], figures: {}, alerts, today: TODAY })!;
    expect(h).not.toBeNull();
    expect(h.sample).toBe(true);
    expect(h.road.find((s) => s.state === "now")?.id).toBe("recruitment");
    expect(h.now).toEqual({ stepName: "recruitment", days: 40 });
    // The sample's made-up numbers are never listed as the person's own.
    expect(h.numbers).toEqual([]);
    expect(h.next.length).toBeGreaterThan(0);
    expect(h.peers).toBeNull();
    // What the account itself follows is real, sample or not.
    expect(h.alerts).toEqual(alerts);
  });

  it("is never a sample once the account saves a case of its own", () => {
    const h = buildGreenCardHome({ cases: [{ ...permCase, _id: "s", isSample: true }, permCase], receipts: [], figures: {}, alerts: [], today: TODAY })!;
    expect(h.sample).toBe(false);
    expect(h.numbers.map((n) => n.number)).toEqual(["G-100-00000-000000"]);
  });

  it("passes the account's alerts through, and gives nothing it can't read", () => {
    const alerts = [{ label: "The receipt block, IOE09", email: true, phone: false, telegram: true, href: "/settings?tab=notifications" }];
    const h = buildGreenCardHome({ cases: [permCase], receipts: [], figures: {}, alerts, today: TODAY })!;
    expect(h.alerts).toEqual(alerts);
    expect(h.peers).toBeNull();
    expect(h.doNow).toBeNull();
  });
});

describe("people like you, from the receipt's own month", () => {
  const withCohort = (r: string, form: string, decided: number, full = true): ReceiptFigures => ({
    ...figure(r, form),
    reached: null,
    cohort: { month: "2026-05", decided, counted: 45720, full },
  });

  it("places the furthest receipt among the cases filed online the same month, our own count, linked to its form", () => {
    const h = buildGreenCardHome({
      cases: [],
      receipts: [receipt(I765, "I-765"), receipt(I485, "I-485", watched)],
      figures: { [I765]: withCohort(I765, "I-765", 0.5), [I485]: withCohort(I485, "I-485", 0.38) },
      alerts: [],
      today: TODAY,
    })!;
    expect(h.peers).toMatchObject({
      line: `38% of the I-485s with IOE numbers filed in May 2026 are decided. Yours is among the 62% still waiting. ${I485_KINDS_LINE}`,
      share: 0.38,
      standing: "waiting",
      href: "/uscis-processing-times/i-485",
    });
    expect(h.peers!.rows).toEqual([{ kind: "measured", text: "Every one of the 45,720 cases filed that month, among the USCIS receipts we check." }]);
  });

  it("puts an approved receipt ahead of the ones still waiting, and names a sampled month as a draw", () => {
    const approved = { ...watched, status: "Case Was Approved", group: "approved" };
    const h = buildGreenCardHome({ cases: [], receipts: [receipt(I485, "I-485", approved)], figures: { [I485]: withCohort(I485, "I-485", 0.38, false) }, alerts: [], today: TODAY })!;
    expect(h.peers!.line).toBe("38% of the I-485s with IOE numbers filed in May 2026 are decided. Yours is among them, ahead of the 62% still waiting.");
    expect(h.peers!.standing).toBe("ahead");
    expect(h.peers!.rows[0]!.text).toMatch(/^A random [0-9,]+ of the cases filed that month/);
  });

  it("never calls a denied receipt ahead of anyone", () => {
    const denied = { ...watched, status: "Case Was Denied", group: "denied" };
    const h = buildGreenCardHome({ cases: [], receipts: [receipt(I485, "I-485", denied)], figures: { [I485]: withCohort(I485, "I-485", 0.38) }, alerts: [], today: TODAY })!;
    expect(h.peers).toMatchObject({ line: "38% of the I-485s with IOE numbers filed in May 2026 are decided. Yours is among them.", standing: "decided" });
  });

  it("says a waiting receipt is still waiting when every counted case of its month is decided", () => {
    const h = buildGreenCardHome({ cases: [], receipts: [receipt(I485, "I-485", watched)], figures: { [I485]: withCohort(I485, "I-485", 1) }, alerts: [], today: TODAY })!;
    expect(h.peers).toMatchObject({ line: "100% of the I-485s with IOE numbers filed in May 2026 are decided. Yours is still waiting.", standing: "waiting" });
  });

  it("is nothing without a receipt month on record", () => {
    expect(buildGreenCardHome({ cases: [], receipts: [receipt(I485, "I-485")], figures: {}, alerts: [], today: TODAY })!.peers).toBeNull();
  });
});

describe("where the road is when no step is under way", () => {
  const home = (cases: (typeof permCase)[], receipts: ReturnType<typeof receipt>[] = []) => buildGreenCardHome({ cases, receipts, figures: {}, alerts: [], today: TODAY })!;

  it("names the step a denial stopped it at, never the end of the road", () => {
    const denied = { ...permCase, i140FilingDate: "2026-03-02", i140DenialDate: "2026-08-03" } as typeof permCase;
    expect(home([denied]).now).toEqual({ stepName: "the I-140", days: null, stopped: true });
  });

  it("claims no step for a followed receipt no green card road files", () => {
    expect(home([], [receipt("IOE0000000014", "N-400")]).now).toEqual({ stepName: null, days: null });
  });
});

describe("a case whose I-140 is filed reads the I-140 step at home", () => {
  const { eta9089CertificationDate: _certified, ...undated } = permCase;
  void _certified;
  it.each([
    ["with every date", permCase],
    ["with no certification date typed", undated],
    ["with its stage still at the ETA 9089", { ...undated, caseStatus: "eta9089" as const }],
    ["with DOL's live status not read as certified yet", { ...undated, caseStatus: "eta9089" as const, liveStatus: "ANALYST REVIEW" }],
    ["with the receipt number and no filing date", { ...permCase, i140FilingDate: undefined, i140ReceiptNumber: I140 }],
  ])("%s", (_name, c) => {
    // Act
    const h = buildGreenCardHome({ cases: [c], receipts: [], figures: {}, alerts: [], today: TODAY })!;
    // Assert
    expect(h.now.stepName).toBe("the I-140");
    expect(stepAt(h.road)?.id).toBe("i140");
    expect(h.next.map((s) => s.label)).not.toContain("PERM");
  });
});

describe("people like you, on an EB-5 case", () => {
  it("speaks for its I-526, by the form USCIS's record names", () => {
    const eb5 = { ...permCase, _id: "eb5", caseStatus: "i140" as const, ebCategory: "EB-5", i140FilingDate: "2026-05-05", i140ReceiptNumber: I485 };
    const h = buildGreenCardHome({
      cases: [eb5] as never,
      receipts: [{ ...receipt(I485, "I-526", watched), caseId: "eb5", field: "i140ReceiptNumber" }] as never,
      figures: { [I485]: { ...figure(I485, "I-526E"), reached: null, cohort: { month: "2026-05", decided: 0.1, counted: 300, full: true } } },
      alerts: [],
      today: TODAY,
    })!;
    expect(h.peers).toMatchObject({ line: expect.stringContaining("10% of the I-526Es with IOE numbers filed in May 2026"), href: "/uscis-processing-times/i-526e" });
  });
});

describe("people like you, from the PERM filing month", () => {
  const month = { month: "2025-09", total: 12000, pending: 4200, decided: 7800, decidedPct: 65, analystReview: 4000 };
  const corpus = { backlog: [{ ...month, month: "2025-08" }, month] } as never;
  const pending = { ...permCase, caseStatus: "perm" as const, eta9089CertificationDate: undefined, i140FilingDate: undefined };
  const home = (cases: readonly object[], c: unknown = corpus) =>
    buildGreenCardHome({ cases: cases as never, receipts: [], figures: {}, alerts: [], corpus: c as never, today: TODAY })!;

  it("places a pending PERM case among the applications filed the same month, from DOL's records we read", () => {
    expect(home([pending]).peers).toEqual({
      line: "65% of the PERM applications filed in September 2025 are decided. Yours is among the 35% still waiting.",
      share: 0.65,
      standing: "waiting",
      rows: [{ kind: "measured", text: "DOL's case records: 12,000 PERM applications filed that month." }],
      source: "DOL's case records",
      href: "/perm-queue",
    });
  });

  it("moves a PERM case DOL's live record shows as certified on to the I-140, never among its month's waiting cases", () => {
    // Dec 20 2026: a certified case read "at PERM" with a decision window until its certification day was typed.
    const got = home([{ ...pending, caseNumber: "G-100-25260-123456", liveStatus: "CERTIFIED" }]);
    expect(got.now).toMatchObject({ stepName: "the I-140" });
    expect(got.peers?.line ?? "").not.toMatch(/still waiting/);
  });

  it("follows the case past PERM: an I-140 filed is never placed among its PERM month", () => {
    // Arrange: the Dec 14 report, a PERM filed in a month the count holds and the I-140 filed since
    const atI140 = { ...permCase, eta9089CertificationDate: undefined };
    // Act
    const peers = home([atI140]).peers;
    // Assert
    expect(peers?.line ?? "").not.toMatch(/PERM applications/);
  });

  it("never calls a denied PERM case ahead of anyone", () => {
    expect(home([{ ...pending, eta9089DenialDate: "2026-06-01" }]).peers).toMatchObject({
      line: "65% of the PERM applications filed in September 2025 are decided. Yours is among them.",
      standing: "decided",
    });
  });

  it("says a waiting case is still waiting when every counted case of its month is decided", () => {
    const all = { backlog: [{ ...month, pending: 0, decided: 12000, decidedPct: 100 }] };
    expect(home([pending], all).peers!.line).toBe("100% of the PERM applications filed in September 2025 are decided. Yours is still waiting.");
  });

  it("lets the receipt of the step the case is on speak, never one of a step it isn't on", () => {
    const cohort = (r: string, form: string) => ({ ...figure(r, form), reached: null, cohort: { month: "2026-05", decided: 0.38, counted: 45720, full: true } });
    const at = (receipts: HomeReceiptInput[], figures: Record<string, ReceiptFigures>) =>
      buildGreenCardHome({ cases: [permCase], receipts, figures, alerts: [], corpus, today: TODAY })!.peers;
    // The case is at its I-140: the I-140's month speaks.
    expect(at([receipt(I140, "I-140", watched)], { [I140]: cohort(I140, "I-140") })!.line).toMatch(/^38% of the I-140s/);
    // An I-485 receipt the case isn't on (followed, or a family member's) never speaks for it, nor does the PERM month.
    expect(at([receipt(I485, "I-485", watched)], { [I485]: cohort(I485, "I-485") })?.line ?? "").not.toMatch(/I-485s|PERM applications/);
  });

  it("drops an earlier step's receipt once the case has moved past it", () => {
    const atI485 = { ...permCase, i140ApprovalDate: "2026-10-01", i485FilingDate: "2026-11-02", greenCardPath: "adjustment" as const };
    const cohort = (r: string, form: string, decided: number) => ({ ...figure(r, form), reached: null, cohort: { month: "2026-05", decided, counted: 45720, full: true } });
    const h = buildGreenCardHome({
      cases: [atI485],
      receipts: [receipt(I140, "I-140", watched), receipt(I485, "I-485", watched)],
      figures: { [I140]: cohort(I140, "I-140", 0.9), [I485]: cohort(I485, "I-485", 0.38) },
      alerts: [],
      corpus,
      today: TODAY,
    })!;
    expect(h.peers!.line).toMatch(/^38% of the I-485s/);
    const onlyI140 = buildGreenCardHome({ cases: [atI485], receipts: [receipt(I140, "I-140", watched)], figures: { [I140]: cohort(I140, "I-140", 0.9) }, alerts: [], corpus, today: TODAY })!;
    expect(onlyI140.peers?.line ?? "").not.toMatch(/I-140s|PERM applications/);
  });

  it("is nothing without the month in DOL's record, an empty month, a road with no PERM, or the sample", () => {
    expect(home([pending], { backlog: [{ ...month, month: "2025-10" }] }).peers).toBeNull();
    expect(home([pending], { backlog: [{ ...month, total: 0, pending: 0, decided: 0, decidedPct: null }] }).peers).toBeNull();
    expect(home([pending], null).peers).toBeNull();
    expect(home([{ ...pending, eta9089FilingDate: undefined, caseBasis: "niw" }]).peers).toBeNull();
    expect(home([{ ...pending, isSample: true }]).peers).toBeNull();
  });
});

describe("people like you, when too few people reported a case like it", () => {
  const time = (months: number, max = months) => ({ min: months, max, postedOn: "2026-12-15", where: "all offices" });
  const figures = (more: object) => ({ steps: { i485: { official: null, measured: null, community: null }, ead: { official: null, measured: null, community: null } }, unreadable: [], ...more }) as never;
  const home = (c: object, more: object) => buildGreenCardHome({ cases: [c] as never, receipts: [], figures: {}, alerts: [], stepFigures: figures(more), today: TODAY })!.peers;
  const eb1 = { ...permCase, caseStatus: "i140" as const, caseBasis: "eb1", ebCategory: "EB-1A", eta9089FilingDate: undefined, eta9089CertificationDate: undefined, i140FilingDate: "2026-06-01" };

  it("answers with USCIS's posted time for the case's own category, from its own filing", () => {
    const key = petitionPostedKey(petitionPostedRow(eb1)!);
    expect(home(eb1, { petitions: { [key]: time(20.5) } })).toMatchObject({
      line: expect.stringMatching(/^Yours is at day \d+\. USCIS posts its own time for cases like it: 80% of the ones it finished took 20\.5 months or less\.$/),
      share: null,
      rows: [{ kind: "official", text: "Posted December 15, 2026 (all offices)." }],
    });
    expect(home(eb1, { petitions: { [key]: time(6, 20.5) } })!.line).toContain("took 6 to 20.5 months or less, by the office.");
  });

  it("leaves a premium petition to its own clock, and says nothing when nothing is posted", () => {
    const key = petitionPostedKey(petitionPostedRow(eb1)!);
    expect(home({ ...eb1, i140PremiumProcessing: true }, { petitions: { [key]: time(20.5) } })).toBeNull();
    expect(home(eb1, { petitions: null })).toBeNull();
  });
});

describe("when the next step should come", () => {
  const FIGURES = {
    steps: {
      i485: { official: { min: 6, max: 10, postedOn: "2026-11-20", where: "field offices" }, measured: null, community: null },
      ead: { official: null, measured: null, community: null },
    },
    unreadable: [],
  } as never;
  const pending = { ...permCase, _id: "c485", caseStatus: "i485" as const, i140ApprovalDate: "2026-02-01", i485FilingDate: "2026-06-01" };

  it("gives a pending I-485's next step USCIS's posted time from its filing, the case page's rule", () => {
    const h = buildGreenCardHome({ cases: [pending], receipts: [], figures: {}, alerts: [], stepFigures: FIGURES, today: TODAY })!;
    expect(stepAt(h.road)?.id).toBe("i485");
    expect(h.next[0]!.window).toBe("by April 2027");
  });

  it("gives no window without USCIS's figures, or before the I-485 is filed", () => {
    expect(buildGreenCardHome({ cases: [pending], receipts: [], figures: {}, alerts: [], today: TODAY })!.next[0]!.window).toBeNull();
    expect(buildGreenCardHome({ cases: [permCase], receipts: [], figures: {}, alerts: [], stepFigures: FIGURES, today: TODAY })!.next[0]!.window).toBeNull();
  });
});

describe("the account's alerts, as the home lists them", () => {
  it("lists every active follow by what it follows, by email, the one channel the account's follows record", () => {
    const state = {
      caseAlerts: [{ caseNumber: "G-100-00000-000000", confirmed: true, active: true }, { caseNumber: "G-100-00000-000001", confirmed: true, active: false }],
      uscisAlerts: [{ receipt: I140, confirmed: false, active: true }],
      queueAlerts: [{ filingMonth: "2026-04", queue: "analyst", confirmed: true, active: true }],
      bulletinAlerts: [{ category: "EB2", country: "india", confirmed: true, active: true }],
      employerAlerts: [{ slug: "example-co", employerName: "Example Co", confirmed: true, active: true }, { slug: h1bFollowKey("example-co"), employerName: "Example Co", confirmed: true, active: true }],
      blockAlerts: [{ block: "IOE09", confirmed: true, active: true }, { block: "DAILY", confirmed: true, active: true }],
      monthAlerts: [{ form: "I-765", month: "2026-10", confirmed: true, active: true }, { form: "I-765", month: "2026-01", confirmed: true, active: false }],
      postedAlerts: [{ what: "the N-400", confirmed: true, active: true }],
      policyAlerts: [{ what: "TPS notices for Haiti", confirmed: true, active: true }],
    };
    const got = homeAlertsFrom(state);
    expect(got.map((a) => a.label)).toEqual([
      "PERM case G-100-00000-000000",
      `Receipt ${I140}`,
      "DOL's line for cases filed in April 2026",
      "Visa bulletin, EB-2 for India",
      "Example Co",
      "Example Co, new H-1B filings",
      "Receipt block IOE09",
      "Receipt blocks that moved, daily",
      "I-765s filed in October 2026",
      "USCIS's posted time for the N-400",
      "TPS notices for Haiti",
    ]);
    expect(got[1]).toMatchObject({ email: false, phone: false, telegram: false });
    expect(got[0]).toMatchObject({ email: true, href: "/settings?tab=notifications" });
  });

  it("is empty with no state", () => {
    expect(homeAlertsFrom(null)).toEqual([]);
  });
});

describe("the home's case is the person's own road", () => {
  // Codex review Dec 12 2026: the home took the case furthest along, which could be a spouse's or a duplicate, while
  // the timeline took the marked road: one rule now (roadShownOf, convex/lib/ownRoad.ts).
  const mine = { ...permCase, _id: "mine", _creationTime: 1, ownRoad: true as const, eta9089FilingDate: "2026-01-10", i140ApprovalDate: undefined };
  const spouse = { ...permCase, _id: "spouse", _creationTime: 2, householdRole: "spouse", i485FilingDate: "2026-05-01", i140ApprovalDate: "2026-03-01" };
  it("picks the marked road, never a family member's case further along", () => {
    expect(mainCaseOf([mine, spouse] as never)?._id).toBe("mine");
    expect(mainCaseOf([spouse, mine] as never)?._id).toBe("mine");
  });
  it("draws the home's road from that case: the person is at PERM, not the spouse's I-485", () => {
    const home = buildGreenCardHome({ cases: [mine, spouse] as never, receipts: [], figures: {}, alerts: [], today: TODAY } as never);
    expect(home!.road.find((s) => s.state === "now")?.id).not.toBe("i485");
  });
});

describe("which case each line is for, when the account holds more than one", () => {
  // Reserved test receipts, one per case, so a line read from the wrong case shows which one it came from.
  const R = { own: "IOE0000000031", family: "IOE0000000032", kin: "IOE0000000033", sample: "IOE0000000035", tps: "IOE0000000036" };
  const month = (r: string, form: string, decided: number): ReceiptFigures => ({
    ...figure(r, form),
    reached: null,
    cohort: { month: "2026-05", decided, counted: 45720, full: true },
  });
  const on = (r: string, form: string, caseId: string, field: string): HomeReceiptInput => ({ receipt: r, form, watch: watched, caseId, field });
  // The person's own job road, at its I-485 with its receipt in; its own month is 38% decided.
  const job = {
    ...permCase,
    _id: "job",
    _creationTime: 1,
    ownRoad: true as const,
    i140ApprovalDate: "2026-10-01",
    i485FilingDate: "2026-11-02",
    greenCardPath: "adjustment" as const,
    i485ReceiptNumber: R.own,
  };
  // Another case at its I-485 with an answer due on it: its month is 90% decided.
  const other = (over: object) => ({
    ...job,
    ownRoad: undefined,
    caseNumber: undefined,
    rfeEntries: [{ form: "I-485", responseDueDate: "2026-12-20" }],
    ...over,
  });
  const build = (cases: readonly object[], receipts: HomeReceiptInput[], figures: Record<string, ReceiptFigures>, extra: object = {}) =>
    buildGreenCardHome({ cases: cases as never, receipts, figures, alerts: [], today: TODAY, ...extra })!;
  const numberOf = (h: NonNullable<ReturnType<typeof buildGreenCardHome>>, r: string) => h.numbers.find((n) => n.number === r);

  it("two roads of the person's own: each line names the job road it's read from, never the family road's figures", () => {
    // Arrange
    const family = other({ _id: "fam", _creationTime: 2, ownCase: true, caseBasis: "family", i485ReceiptNumber: R.family });
    // Act
    const h = build(
      [job, family],
      [on(R.own, "I-485", "job", "i485ReceiptNumber"), on(R.family, "I-485", "fam", "i485ReceiptNumber")],
      { [R.own]: month(R.own, "I-485", 0.38), [R.family]: month(R.family, "I-485", 0.9) },
    );
    // Assert
    expect(h.whose).toEqual({ title: "Your EB-2 green card", named: false });
    expect(h.peers!.line).toMatch(/^38% of the I-485s/);
    // The family road's answer due is its own, never the job road's to-do.
    expect(h.doNow).toBeNull();
    expect(numberOf(h, R.own)?.whose?.title).toBe("Your EB-2 green card");
    expect(numberOf(h, R.family)?.whose?.title).toBe("Your green card through family");
  });

  it.each([
    ["spouse", "Your spouse's case"],
    ["child", "Your child's case"],
  ])("the person's own case and a %s's: theirs is listed as theirs and never speaks for the person's road", (role, title) => {
    // Arrange: the person's own road holds no receipt yet; the family member's I-485 does
    const own = { ...job, i485ReceiptNumber: undefined };
    const kin = other({ _id: "kin", _creationTime: 2, householdRole: role, i485ReceiptNumber: R.kin });
    // Act
    const h = build([own, kin], [on(R.kin, "I-485", "kin", "i485ReceiptNumber")], { [R.kin]: month(R.kin, "I-485", 0.9) });
    // Assert
    expect(h.whose).toEqual({ title: "Your case", named: false });
    expect(numberOf(h, R.kin)?.whose).toEqual({ title, named: false });
    expect(h.peers?.line ?? "").not.toMatch(/I-485s with IOE numbers/);
    expect(h.doNow).toBeNull();
  });

  it("an H-1B beside the green card road: the road's lines are named for the green card", () => {
    const visa = { _id: "visa", _creationTime: 3, ownVisa: true, caseType: "h1b", caseStatus: "pwd" };
    const h = build([job, visa], [on(R.own, "I-485", "job", "i485ReceiptNumber")], { [R.own]: month(R.own, "I-485", 0.38) });
    expect(h.whose?.title).toBe("Your EB-2 green card");
    expect(numberOf(h, R.own)?.whose?.title).toBe("Your EB-2 green card");
    expect(h.peers!.line).toMatch(/^38% of the I-485s/);
  });

  it("a sample case beside a real one: nothing is named, and the sample's receipt is listed nowhere and places nothing", () => {
    const sample = { ...job, _id: "s", _creationTime: 0, ownRoad: undefined, isSample: true, i485ReceiptNumber: R.sample };
    const h = build(
      [sample, job],
      [on(R.sample, "I-485", "s", "i485ReceiptNumber"), on(R.own, "I-485", "job", "i485ReceiptNumber")],
      { [R.sample]: month(R.sample, "I-485", 0.9), [R.own]: month(R.own, "I-485", 0.38) },
    );
    expect(h.whose).toBeNull();
    expect(h.numbers.map((n) => n.number)).not.toContain(R.sample);
    expect(h.numbers.some((n) => n.whose)).toBe(false);
    expect(h.peers!.line).toMatch(/^38% of the I-485s/);
    // An account holding only the sample, its receipt included, gets the sample's road, with nothing listed as its own.
    const alone = build([sample], [on(R.sample, "I-485", "s", "i485ReceiptNumber")], { [R.sample]: month(R.sample, "I-485", 0.9) });
    expect(alone.sample).toBe(true);
    expect(alone.numbers).toEqual([]);
  });

  it("never times a TPS work permit by the usual for one filed with an I-485", () => {
    // Arrange: USCIS's posted time for a work permit with a pending I-485, and the TPS road kept beside the green card
    const FIGURES = {
      steps: {
        i485: { official: null, measured: null, community: null },
        ead: { official: { min: 3, max: 5, postedOn: "2026-11-20", where: "service centers" }, measured: null, community: null },
      },
      unreadable: [],
    } as never;
    const tps = { _id: "tps", _creationTime: 2, ownCase: true, caseBasis: "tps", caseStatus: "tps", eadReceiptNumber: R.tps, eadFilingDate: "2026-06-01" };
    // Act
    const h = build([job], [on(R.tps, "I-765", "tps", "eadReceiptNumber")], {}, { allCases: [job, tps], stepFigures: FIGURES });
    const control = build([{ ...job, eadFilingDate: "2026-06-01" }], [on(R.tps, "I-765", "job", "eadReceiptNumber")], {}, { stepFigures: FIGURES });
    // Assert
    expect(numberOf(h, R.tps)?.compare ?? null).toBeNull();
    expect(numberOf(h, R.tps)?.whose?.title).toBe("Your TPS case");
    expect(numberOf(control, R.tps)?.compare).toMatch(/work permits for a pending I-485/);
  });
});
