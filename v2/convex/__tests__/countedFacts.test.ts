/**
 * Every fact on a saved case that changes a wait, counted in the public figures (lib/countedFacts.ts, through GET
 * /reported-export): only for an account that agreed to the policy naming them, only the named fields, and never one the
 * policy says never counts.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { ASYLUM_COUNTED_FIELDS, BALCA_ANSWER_COUNTED, COUNTED_FIELDS, NEVER_COUNTED, PERM_REVIEW_FIELDS, countedFacts } from "../lib/countedFacts";
import { CASE_RECEIPT_FIELDS } from "../lib/caseReceipts";
import { casesTable } from "../lib/casesTable";
import { ACCOUNT_UPDATES_VERSION, ASYLUM_FEE_VERSION, PERM_REVIEWS_VERSION, PUBLIC_FIGURES_VERSION } from "../lib/policyConsent";
import { buildDefaultProfile } from "../lib/userDefaults";

const SECRET = "test-watched-secret-0123456789";
afterEach(() => vi.unstubAllEnvs());

const TABLE = new Set(Object.keys((casesTable as unknown as { validator: { fields: object } }).validator.fields));
const COUNTED = new Set<string>([...Object.values(COUNTED_FIELDS).flat(), ...ASYLUM_COUNTED_FIELDS]);

const caseRow = (userId: Id<"users">, over: Record<string, unknown> = {}) => ({
  userId,
  employerName: "ACME Robotics",
  positionTitle: "Engineer",
  caseStatus: "i140" as const,
  progressStatus: "working" as const,
  rfiEntries: [],
  rfeEntries: [],
  notes: [],
  isProfessionalOccupation: false,
  isFavorite: false,
  priorityLevel: "normal" as const,
  tags: [],
  calendarSyncEnabled: true,
  documents: [],
  recruitmentApplicantsCount: 0,
  additionalRecruitmentMethods: [],
  createdAt: 1,
  updatedAt: 1795118400000,
  ...over,
});

type Account = { signup?: string; profile?: Record<string, unknown>; cases?: Record<string, unknown>[] };

async function world(accounts: Record<string, Account>, open = "on") {
  vi.stubEnv("WATCHED_CASES_SECRET", SECRET);
  vi.stubEnv("PUBLIC_FIGURES_OPEN", open);
  const t = createTestContext();
  const ids = await t.run(async (ctx) => {
    const out: Record<string, Id<"users">> = {};
    for (const [name, a] of Object.entries(accounts)) {
      const id = await ctx.db.insert("users", { email: `${name}@example.com`, ...(a.signup ? { signupPolicyVersion: a.signup } : {}) });
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(id), countCaseDates: true, countCaseDatesAt: 1, ...a.profile });
      for (const c of a.cases ?? [{ pwdFilingDate: "2025-01-10" }]) await ctx.db.insert("cases", caseRow(id, c) as never);
      out[name] = id;
    }
    return out;
  });
  const read = async () =>
    (await (await t.fetch("/reported-export", { headers: { "x-watched-secret": SECRET } })).json()) as {
      cases: { facts?: Record<string, unknown>; updates?: unknown }[];
      asylum: Record<string, unknown>[];
    };
  const as = (name: string) => t.withIdentity({ subject: ids[name]!, email: `${name}@example.com` });
  return { t, ids, read, as };
}
const NEW = { signup: PUBLIC_FIGURES_VERSION };

describe("which fields count", () => {
  it("are the cases table's own, and none the policy says never counts", () => {
    for (const f of COUNTED) expect(TABLE, f).toContain(f);
    for (const f of NEVER_COUNTED) {
      expect(TABLE, f).toContain(f);
      expect(COUNTED, f).not.toContain(f);
    }
    expect([...COUNTED].filter((f) => /ReceiptNumber|CaseNumber|name|title|wage|note/i.test(f))).toEqual([]);
  });

  it("leave everything else of a case behind, whatever the kind", () => {
    const secrets = Object.fromEntries([...TABLE].filter((f) => !COUNTED.has(f)).map((f) => [f, `secret-${f}`]));
    for (const caseBasis of Object.keys(COUNTED_FIELDS)) {
      const sent = JSON.stringify(countedFacts({ ...secrets, caseBasis, rfiEntries: [], rfeEntries: [], countryOfBirth: undefined, chargeabilityCountry: undefined, ebCategory: undefined, i140Category: undefined }));
      expect(sent, caseBasis).not.toContain("secret-");
    }
  });

  it("take a request for evidence as its form and two days, never its words, and no notice of intent to deny", () => {
    const rfeEntries = [
      { id: "1", form: "I-140", title: "Ability to pay", description: "words", receivedDate: "2026-01-05", responseDueDate: "2026-03-05", responseSubmittedDate: "2026-02-01", createdAt: 1 },
      { id: "2", form: "I-140", notice: "deny", receivedDate: "2026-04-05", responseDueDate: "2026-05-05", createdAt: 1 },
      { id: "3", receivedDate: "2026-06-05", responseDueDate: "2026-07-05", createdAt: 1 },
    ];
    expect(countedFacts({ rfeEntries })).toEqual({ basis: "employment", requests: [{ form: "I-140", issued: "2026-01-05", answered: "2026-02-01" }] });
  });

  it("drop the dates kept from before a category changed, and leave a derivative's priority date to the main case", () => {
    expect(countedFacts({ ebCategory: "EB-2-NIW", eta9089FilingDate: "2025-01-01", i140FilingDate: "2025-02-01" })).toEqual({
      basis: "employment", category: "EB-2-NIW", i140FilingDate: "2025-02-01", priorityDate: "2025-02-01",
    });
    expect(countedFacts({ ebCategory: "EB-5", i140FilingDate: "2025-02-01", i485FilingDate: "2026-02-01" })).not.toHaveProperty("i140FilingDate");
    expect(countedFacts({ derivative: true, mainPriorityDate: "2020-01-01", i485FilingDate: "2026-02-01" })).not.toHaveProperty("priorityDate");
  });
});

describe("whose cases count", () => {
  it("only while the switch is on and the account agreed, at sign-up or since; an older one waits for its answer", async () => {
    const w = await world({
      fresh: NEW,
      said: { signup: ASYLUM_FEE_VERSION, profile: { countCaseFactsVersion: PUBLIC_FIGURES_VERSION } },
      older: { signup: ASYLUM_FEE_VERSION },
      off: { ...NEW, profile: { countCaseDates: false } },
    });
    expect((await w.read()).cases.map((c) => c.facts)).toEqual([
      { basis: "employment", pwdFilingDate: "2025-01-10" },
      { basis: "employment", pwdFilingDate: "2025-01-10" },
    ]);
    vi.stubEnv("PUBLIC_FIGURES_OPEN", "");
    const before = (await w.read()).cases;
    expect(before).toHaveLength(3);
    expect(before.some((c) => c.facts)).toBe(false);
  });

  it("an older account's dates go on counting once the policy says so, its other facts only after a yes, and a no stops both", async () => {
    const saved = { pwdFilingDate: "2025-01-10", i140FilingDate: "2025-08-01", chargeabilityCountry: "India", i140ServiceCenter: "Texas" };
    const accounts = { older: { cases: [saved] }, no: { cases: [saved], profile: { countCaseDates: false } }, unset: { cases: [saved], profile: { countCaseDates: undefined } } };
    const w = await world(accounts);
    expect((await w.read()).cases).toEqual([]);
    expect(await w.as("older").query(api.users.caseCounting, {})).toEqual({ on: false, facts: true, all: false });
    vi.stubEnv("EARLIER_DATES_OPEN", "on");
    const counted = (await w.read()).cases;
    expect(counted).toHaveLength(1);
    expect(counted[0]).toMatchObject({ pwdFilingDate: "2025-01-10", i140FilingDate: "2025-08-01" });
    expect(JSON.stringify(counted[0])).not.toMatch(/India|Texas|facts/);
    expect(await w.as("older").query(api.users.caseCounting, {})).toEqual({ on: true, facts: true, all: false });
    expect(await w.as("older").query(api.users.countCasesAsk, {})).toBe(true);
    await w.as("older").mutation(api.users.answerCountCasesAsk, { yes: false, version: PUBLIC_FIGURES_VERSION });
    expect((await w.read()).cases).toEqual([]);
  });

  it("a case an older account and a newer one both keep counts once, by the newer one's facts, whichever comes first", async () => {
    vi.stubEnv("EARLIER_DATES_OPEN", "on");
    const saved = { eta9089FilingDate: "2025-08-01", eta9089CaseNumber: "G-100-25213-000000" };
    for (const accounts of [{ firm: { cases: [saved] }, client: { ...NEW, cases: [saved] } }, { client: { ...NEW, cases: [saved] }, firm: { cases: [saved] } }]) {
      const counted = (await (await world(accounts)).read()).cases;
      expect(counted).toHaveLength(1);
      expect(counted[0]!.facts).toMatchObject({ eta9089FilingDate: "2025-08-01" });
    }
  });

  it("every kind of case, a date the person's USCIS account gave included, and never a sample or a duplicate", async () => {
    const w = await world({
      me: {
        ...NEW,
        cases: [
          { caseBasis: "family", familyCategory: "F2A", i130FilingDate: "2025-01-01", countryOfBirth: "MX" },
          { caseBasis: "tps", tpsCountry: "VE", i821FilingDate: "2025-02-01" },
          { caseBasis: "daca", i821dFilingDate: "2025-03-01", dacaRequestType: "renewal" },
          { caseBasis: "k1", k1FilingDate: "2025-04-01" },
          { pwdFilingDate: "2025-05-01", isSample: true },
        ],
      },
    });
    expect((await w.read()).cases.map((c) => c.facts)).toEqual([
      { basis: "family", familyCategory: "F2A", i130FilingDate: "2025-01-01", priorityDate: "2025-01-01", country: "MX" },
      { basis: "tps", i821FilingDate: "2025-02-01" },
      { basis: "daca", dacaRequestType: "renewal", i821dFilingDate: "2025-03-01" },
      { basis: "k1", k1FilingDate: "2025-04-01" },
    ]);
  });

  it("a TPS or DACA denial and request, and a citizenship case's fingerprints, only from an account that agreed", async () => {
    vi.stubEnv("EARLIER_DATES_OPEN", "on");
    const request = (form: string) => ({ rfeEntries: [{ id: "1", form, title: "Identity", description: "words", receivedDate: "2025-04-01", responseDueDate: "2025-06-01", createdAt: 1 }] });
    const cases = [
      { caseBasis: "tps", tpsCountry: "VE", i821DenialDate: "2025-09-01", ...request("I-821") },
      { caseBasis: "daca", i821dDenialDate: "2025-09-02", ...request("I-821D") },
      { caseBasis: "n400", n400BiometricsDate: "2025-03-01" },
    ];
    const got = await (await world({ me: { ...NEW, cases }, older: { cases } })).read();
    expect(got.cases.map((c) => c.facts)).toEqual([
      { basis: "tps", i821DenialDate: "2025-09-01", requests: [{ form: "I-821", issued: "2025-04-01" }] },
      { basis: "daca", i821dDenialDate: "2025-09-02", requests: [{ form: "I-821D", issued: "2025-04-01" }] },
      { basis: "n400", n400BiometricsDate: "2025-03-01" },
    ]);
  });

  it("an asylum case only in the asylum totals, as day counts, and never what a judge decided", async () => {
    const asylum = {
      caseBasis: "asylum", i589FilingDate: "2025-01-01", asylumInterviewDate: "2025-01-31", asylumDecisionDate: "2025-02-10", asylumOffice: "newark",
      asylumOfficeOutcome: "referred", asylumJudgeDecisionDate: "2026-06-06", judgeOutcome: "granted", eadApprovalDate: "2025-08-01",
    };
    const w = await world({ me: { ...NEW, cases: [asylum] }, older: { cases: [asylum] } });
    const got = await w.read();
    expect(got.cases.map((c) => c.facts)).toEqual([{ basis: "asylum", eadApprovalDate: "2025-08-01" }]);
    const one = [expect.any(String)];
    const two = [...one, ...one];
    const factMarks = { filedToInterview: two, interviewToDecision: two, filedToDecision: two, office: one, outcome: one };
    expect(got.asylum).toEqual([{ person: 1, heldBy: [1], factMarks, office: "newark", outcome: "referred", filedToInterview: 30, interviewToDecision: 10, filedToDecision: 40 }]);
    expect(JSON.stringify(got)).not.toContain("2026-06-06");
  });

  it("a saved asylum case and the timeline its owner shared count as one person, and a stranger's as another", async () => {
    const saved = { caseBasis: "asylum", i589FilingDate: "2025-01-01", asylumInterviewDate: "2025-01-31", asylumDecisionDate: "2025-02-10", asylumOfficeOutcome: "referred" };
    const w = await world({ me: { ...NEW, cases: [saved] } });
    const share = (n: number, over: Record<string, unknown>) =>
      w.t.run((ctx) => ctx.db.insert("communityTimelines", {
        editKeyHash: `key-${n}`, ipHash: `ip-${n}`, createdAt: n, updatedAt: n, public: false, status: "approved", category: "asylum", route: "adjustment", ...over,
      } as never));
    await share(1, { i589FiledOn: "2025-01-01", asylumInterviewOn: "2025-01-31" });
    await share(2, { i589FiledOn: "2025-01-01", asylumInterviewOn: "2025-03-02" });
    const { asylum } = await w.read();
    // Each telling is its own row; the timeline that is the saved case is the same person.
    expect(asylum).toHaveLength(3);
    expect(new Set(asylum.map((r) => r.person)).size).toBe(2);
    expect(asylum).toContainEqual(expect.objectContaining({ outcome: "referred", filedToInterview: 30, interviewToDecision: 10 }));
    expect(asylum).toContainEqual(expect.objectContaining({ filedToInterview: 60 }));
  });

  const claim = (n: number, over: Record<string, unknown> = {}) => ({
    caseBasis: "asylum", i589FilingDate: `2025-01-0${n}`, asylumInterviewDate: `2025-02-0${n}`, beneficiaryIdentifier: `Client ${n}`, ...over,
  });
  const people = (rows: Record<string, unknown>[]) => new Set(rows.map((r) => r.person)).size;

  it("a firm's asylum clients are each their own person, all held by the one account, and a client who saves theirs too adds nobody", async () => {
    const receipt = { i589ReceiptNumber: "IOE0000000011" };
    const firm = [claim(1, receipt), claim(2), claim(3), claim(4), claim(5)];
    const alone = (await (await world({ firm: { ...NEW, cases: firm } })).read()).asylum;
    expect(people(alone)).toBe(5);
    expect(alone.map((r) => r.heldBy)).toEqual(Array(5).fill([1]));
    const { asylum } = await (await world({ firm: { ...NEW, cases: firm }, client: { ...NEW, cases: [claim(1, { ...receipt, beneficiaryIdentifier: "Me" })] } })).read();
    expect(people(asylum)).toBe(5);
    const holders = asylum.map((r) => r.heldBy as number[]);
    expect(holders[0]!.some((firm) => holders.every((h) => h.includes(firm)))).toBe(true);
    expect(JSON.stringify(asylum)).not.toMatch(/IOE|Client|Me/);
  });

  it("one person's two asylum cases, a spouse's on the same claim and an older account's never add a person", async () => {
    const w = await world({
      home: { ...NEW, cases: [claim(1), claim(2, { beneficiaryIdentifier: "client 1" }), claim(3, { derivative: true })] },
      older: { cases: [claim(4)] },
    });
    const { asylum } = await w.read();
    expect(asylum).toHaveLength(2);
    expect(people(asylum)).toBe(1);
  });

  describe("a published asylum figure can see that a case it held has left, by its mark", () => {
    setupSchedulerTests();
    const KEY = "a".repeat(64);
    /** Saves the timeline, or saves over it, and has it read and approved. */
    async function share(t: ReturnType<typeof createTestContext>, asylumInterviewOn: string) {
      const input = { category: "asylum", i589FiledOn: "2024-03-10", asylumInterviewOn };
      expect(await t.mutation(internal.communityTimelines.save, { editKeyHash: KEY, ipHash: "b".repeat(64), input })).toMatchObject({ ok: true });
      await t.run(async (ctx) => ctx.db.patch((await ctx.db.query("communityTimelines").first())!._id, { status: "approved" }));
    }

    /** One person's saved case, another's, and a stranger's shared timeline: what each is marked by, and what's left after. */
    async function three() {
      const w = await world({ me: { ...NEW, cases: [claim(1)] }, other: { ...NEW, cases: [claim(5)] } });
      await share(w.t, "2026-03-05");
      const marks = async () => [...new Set((await w.read()).asylum.flatMap((r) => Object.values(r.factMarks as Record<string, string[]>).flat()))].sort();
      const before = await marks();
      // Two facts from each of the three: the filing day and the interview's.
      expect(before).toHaveLength(6);
      for (const m of before) expect(m).toMatch(/^[0-9a-f]{16}$/);
      /** The marks gone since, once somebody did this; everybody else's stay. */
      const gone = async () => {
        const now = await marks();
        return before.filter((m) => !now.includes(m));
      };
      const myCase = (await w.t.run((ctx) => ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", w.ids.me!)).first()))!._id;
      return { ...w, gone, myCase };
    }

    it("when its owner switches counting off", async () => {
      const w = await three();
      await w.as("me").mutation(api.users.setCountCaseDates, { on: false });
      expect(await w.gone()).toHaveLength(2);
    });

    it("when the case is deleted", async () => {
      const w = await three();
      await w.as("me").mutation(api.cases.remove, { id: w.myCase });
      expect(await w.gone()).toHaveLength(2);
    });

    it("when the account is deleted, from the day it's asked for", async () => {
      const w = await three();
      await w.as("me").mutation(api.users.requestAccountDeletion, {});
      expect(await w.gone()).toHaveLength(2);
    });

    it("when a shared timeline is taken back", async () => {
      const w = await three();
      expect(await w.t.mutation(internal.communityTimelines.remove, { editKeyHash: KEY })).toMatchObject({ ok: true });
      expect(await w.gone()).toHaveLength(2);
    });

    it("when a shared timeline's day is edited, that fact's mark alone", async () => {
      const w = await three();
      await share(w.t, "2026-03-06");
      expect(await w.gone()).toHaveLength(1);
    });

    it("when a saved case's day is corrected, that fact's mark alone, and none for an office added", async () => {
      const w = await three();
      await w.t.run((ctx) => ctx.db.patch(w.myCase, { asylumInterviewDate: "2025-02-20", asylumOffice: "newark" }));
      expect(await w.gone()).toHaveLength(1);
    });
  });

  it("a case a firm and its client both keep counts once, from the copy holding more of it", async () => {
    const number = "G-100-26100-111111";
    const w = await world({
      firm: { ...NEW, cases: [{ eta9089CaseNumber: number, eta9089FilingDate: "2026-04-10" }] },
      client: { ...NEW, cases: [{ eta9089CaseNumber: number, eta9089FilingDate: "2026-04-10", countryOfBirth: "IN" }] },
    });
    const { cases } = await w.read();
    expect(cases).toHaveLength(1);
    expect(cases[0]!.facts).toMatchObject({ country: "IN" });
    expect(JSON.stringify(cases)).not.toContain(number);
  });

  // One case of each kind, by its own receipt number and one counted day.
  const KINDS: Record<string, Record<string, unknown>> = {
    i130ReceiptNumber: { caseBasis: "family", i130FilingDate: "2026-01-05" },
    i140ReceiptNumber: { i140FilingDate: "2026-01-05" },
    i485ReceiptNumber: { i485FilingDate: "2026-01-05" },
    i485jReceiptNumber: { i485FilingDate: "2026-01-05" },
    eadReceiptNumber: { eadApprovalDate: "2026-01-05" },
    apReceiptNumber: { apApprovalDate: "2026-01-05" },
    i589ReceiptNumber: { caseBasis: "asylum", eadApprovalDate: "2026-01-05" },
    i730ReceiptNumber: { caseBasis: "asylum", i730FilingDate: "2026-01-05" },
    i821ReceiptNumber: { caseBasis: "tps", i821FilingDate: "2026-01-05" },
    i821dReceiptNumber: { caseBasis: "daca", i821dFilingDate: "2026-01-05" },
    n400ReceiptNumber: { caseBasis: "n400", n400FilingDate: "2026-01-05" },
    o1ReceiptNumber: { caseBasis: "o1", o1FilingDate: "2026-01-05" },
    optReceiptNumber: { caseBasis: "opt", optFilingDate: "2026-01-05" },
    i751ReceiptNumber: { caseBasis: "i751", i751FilingDate: "2026-01-05" },
    otherReceiptNumber: { caseBasis: "other", otherForm: "i90", otherFilingDate: "2026-01-05" },
    h4ReceiptNumber: { caseBasis: "h4", h4FilingDate: "2026-01-05" },
    i539ReceiptNumber: { caseBasis: "h4", h4StatusOnly: true, i539FilingDate: "2026-01-05" },
    k1ReceiptNumber: { caseBasis: "k1", k1FilingDate: "2026-01-05" },
    h1bReceiptNumber: { caseType: "h1b", h1bFilingDate: "2026-01-05" },
  };
  const twoAccounts = (a: Record<string, unknown>[], b: Record<string, unknown>[]) => world({ firm: { ...NEW, cases: a }, client: { ...NEW, cases: b } });

  it("a case two accounts keep counts once whatever its kind, and its receipt number goes nowhere", async () => {
    // Every receipt a case can hold but one: an H-2 petition's workers share it.
    expect(Object.keys(KINDS).sort()).toEqual([...CASE_RECEIPT_FIELDS.map((f) => f.field), "i589ReceiptNumber"].filter((f) => f !== "h2ReceiptNumber").sort());
    const kinds = Object.entries(KINDS);
    const kept = (n: number) => kinds.map(([field, c], i) => ({ ...c, [field]: `IOE${String(n * 100 + i).padStart(10, "0")}` }));
    const one = await (await twoAccounts(kept(1), kept(1))).read();
    expect(one.cases).toHaveLength(kinds.length);
    expect(JSON.stringify(one)).not.toMatch(/IOE\d/);
    expect((await (await twoAccounts(kept(1), kept(2))).read()).cases).toHaveLength(2 * kinds.length);
  });

  it("a masked receipt number, an H-2 petition's or a family's I-539 beside another case never makes two people one", async () => {
    const many = [
      { i140ReceiptNumber: "IOE*123456789", i140FilingDate: "2026-01-05" },
      { caseType: "h2b", h2ReceiptNumber: "IOE0000000021", eadApprovalDate: "2026-01-05" },
      { caseType: "h1b", i539ReceiptNumber: "IOE0000000022", h1bFilingDate: "2026-01-05" },
    ];
    expect((await (await twoAccounts(many, many)).read()).cases).toHaveLength(2 * many.length);
  });

  it("three copies of one case count once when only the third holds both of the numbers the others go by", async () => {
    const perm = { eta9089CaseNumber: "G-100-26100-111111", eta9089FilingDate: "2026-04-10" };
    const i140 = { i140ReceiptNumber: "LIN3512345678", i140FilingDate: "2026-10-05" };
    const w = await world({ employer: { ...NEW, cases: [perm] }, client: { ...NEW, cases: [i140] }, firm: { ...NEW, cases: [{ ...perm, ...i140 }] } });
    const { cases } = await w.read();
    expect(cases).toHaveLength(1);
    expect(cases[0]!.facts).toMatchObject({ eta9089FilingDate: "2026-04-10", i140FilingDate: "2026-10-05" });
  });

  it("an older account that hasn't agreed sends nothing of a kind it never agreed to, shared with a newer one or not", async () => {
    vi.stubEnv("EARLIER_DATES_OPEN", "on");
    const personal = Object.entries(KINDS).filter(([, c]) => c.caseBasis).map(([field, c], i) => ({ ...c, [field]: `IOE00000000${10 + i}` }));
    expect((await (await world({ firm: { cases: personal } })).read()).cases).toEqual([]);
    const shared = await (await world({ firm: { cases: personal }, client: { ...NEW, cases: [personal[0]!] } })).read();
    expect(shared.cases.map((c) => c.facts?.basis)).toEqual([personal[0]!.caseBasis]);
  });

  it("two strangers' cases both count when only an office's own number, one LCA or one wage request matches", async () => {
    const i140 = (n: string) => ({ i140ReceiptNumber: n, i140FilingDate: "2026-04-10" });
    const w = await world({
      a: { ...NEW, cases: [{ caseNumber: "12", ...i140("LIN3512345671") }, { caseNumber: "I-200-26100-000001", ...i140("LIN3512345672") }, { pwdCaseNumber: "P-100-26100-000001", ...i140("LIN3512345673") }] },
      b: { ...NEW, cases: [{ caseNumber: "12", ...i140("LIN3512345674") }, { caseNumber: "I-200-26100-000001", ...i140("LIN3512345675") }, { pwdCaseNumber: "P-100-26100-000001", ...i140("LIN3512345676") }] },
    });
    expect((await w.read()).cases).toHaveLength(6);
  });

  it("a spouse's own case counts beside the main applicant's, whatever petition number it carries", async () => {
    const i140ReceiptNumber = "LIN3512345678";
    const w = await world({
      home: { ...NEW, cases: [
        { i140ReceiptNumber, i485FilingDate: "2026-04-10", i485ReceiptNumber: "IOE0000000011" },
        { i140ReceiptNumber, derivative: true, i485FilingDate: "2026-04-11", i485ReceiptNumber: "IOE0000000012" },
      ] },
    });
    expect((await w.read()).cases.map((c) => c.facts!.i485FilingDate)).toEqual(["2026-04-10", "2026-04-11"]);
  });
});

describe("the one question", () => {
  it("goes to every account from before with a case, counting already or not, a firm's included, and never to one that said no", async () => {
    const many = Array.from({ length: 6 }, () => ({ pwdFilingDate: "2025-01-10" }));
    const w = await world({
      older: {}, unset: { profile: { countCaseDates: undefined } }, firm: { cases: many }, fresh: NEW,
      no: { profile: { countCaseDates: false, countCaseDatesAskedAt: 1 } }, off: { profile: { countCaseDates: false } }, empty: { cases: [] },
    });
    const asked = async () => Object.fromEntries(await Promise.all(Object.keys(w.ids).map(async (n) => [n, await w.as(n).query(api.users.countCasesAsk, {})])));
    expect(await asked()).toEqual({ older: true, unset: true, firm: true, fresh: false, no: false, off: false, empty: false });
  });

  it("a yes counts them, a no switches it all off, and neither is asked over", async () => {
    const w = await world({ yes: {}, no: {} });
    expect(await w.as("yes").query(api.users.caseCounting, {})).toEqual({ on: false, facts: true, all: false });
    await w.as("yes").mutation(api.users.answerCountCasesAsk, { yes: true, version: PUBLIC_FIGURES_VERSION });
    await w.as("no").mutation(api.users.answerCountCasesAsk, { yes: false, version: PUBLIC_FIGURES_VERSION });
    expect((await w.read()).cases).toHaveLength(1);
    expect(await w.as("yes").query(api.users.caseCounting, {})).toEqual({ on: true, facts: true, all: true });
    expect(await w.as("no").query(api.users.caseCounting, {})).toEqual({ on: false, facts: true, all: false });
    for (const who of ["yes", "no"]) expect(await w.as(who).query(api.users.countCasesAsk, {})).toBe(false);
  });

  it("a yes given on a page still showing the older words doesn't count as a yes to these", async () => {
    const w = await world({ me: {} });
    await w.as("me").mutation(api.users.answerCountCasesAsk, { yes: true });
    await w.as("me").mutation(api.users.setCountCaseDates, { on: true });
    expect((await w.read()).cases).toEqual([]);
    expect(await w.as("me").query(api.users.countCasesAsk, {})).toBe(true);
    await w.as("me").mutation(api.users.setCountCaseDates, { on: true, version: PUBLIC_FIGURES_VERSION });
    expect((await w.read()).cases).toHaveLength(1);
  });
});

describe("a PERM's audit answer, reconsideration and appeal", () => {
  const REVIEWS = { eta9089AuditResponseDate: "2025-03-01", eta9089ReconsiderationDate: "2025-07-10", eta9089ReconsiderationDeniedDate: "2025-10-01", eta9089BalcaRequestDate: "2025-10-20" };
  const DECIDED = { eta9089BalcaDecisionDate: "2026-06-01" };
  const PERM = { eta9089FilingDate: "2024-06-01", eta9089AuditDate: "2025-02-01", eta9089DenialDate: "2025-06-20" };
  const CASE = { ...PERM, ...REVIEWS, ...DECIDED };
  const sent = (rows: { facts?: Record<string, unknown> }[]) => rows.map((r) => Object.keys(REVIEWS).filter((f) => r.facts?.[f] !== undefined).length);
  const world2 = (accounts: Record<string, Account>, open = "on") => (vi.stubEnv("PERM_REVIEW_FIGURES_OPEN", open), world(accounts));

  it("are the case's own, sent only for an account that agreed, and never without its labor certification", () => {
    for (const f of [...PERM_REVIEW_FIELDS, "eta9089BalcaDecisionDate"]) {
      expect(TABLE, f).toContain(f);
      expect(COUNTED, f).not.toContain(f);
    }
    expect(countedFacts(CASE)).toEqual({ basis: "employment", ...PERM, priorityDate: "2024-06-01" });
    expect(countedFacts(CASE, true)).toMatchObject({ ...PERM, ...REVIEWS });
    for (const not of [{ ebCategory: "EB-2-NIW" }, { caseBasis: "family" }, { derivative: true }]) expect(sent([{ facts: countedFacts({ ...CASE, ...not }, true) ?? {} }]), JSON.stringify(not)).toEqual([0]);
  });

  it("count the day the appeals board decided with the rest of them, and never alone", () => {
    expect(BALCA_ANSWER_COUNTED).toBe(true);
    expect(countedFacts(CASE, true)).toMatchObject(DECIDED);
    expect(countedFacts(CASE)).not.toHaveProperty("eta9089BalcaDecisionDate");
    expect(countedFacts(CASE, true, false)).not.toHaveProperty("eta9089BalcaDecisionDate");
  });

  it("count from the start for an account made after the line, and after a yes for one from before", async () => {
    const w = await world2({ after: { signup: PERM_REVIEWS_VERSION, cases: [CASE] }, before: { ...NEW, cases: [{ ...CASE, ebCategory: "EB-2" }] } });
    const mine = async (who: string) => (await w.as(who).query(api.savedFactUses.mine, {})).filter((m) => m.use === "permReviews");
    expect(sent((await w.read()).cases)).toEqual([4, 0]);
    expect(await mine("after")).toEqual([{ use: "permReviews", on: true, ask: false }]);
    expect(await mine("before")).toEqual([{ use: "permReviews", on: false, ask: true }]);
    await w.as("before").mutation(api.savedFactUses.answer, { use: "permReviews", yes: true });
    expect(sent((await w.read()).cases)).toEqual([4, 4]);
    // A no afterwards takes them out again, and the rest of the case goes on counting.
    await w.as("before").mutation(api.savedFactUses.answer, { use: "permReviews", yes: false });
    const { cases } = await w.read();
    expect(sent(cases)).toEqual([4, 0]);
    expect(cases[1]!.facts).toMatchObject(PERM);
  });

  it("a no is kept and never asked over, whatever else the account agrees to later", async () => {
    const w = await world2({ older: { signup: ASYLUM_FEE_VERSION, cases: [CASE] } });
    const mine = async () => (await w.as("older").query(api.savedFactUses.mine, {})).filter((m) => m.use === "permReviews");
    // Not asked before the account says its cases count at all, and that yes isn't a yes to these.
    expect(await mine()).toEqual([]);
    await w.as("older").mutation(api.users.answerCountCasesAsk, { yes: true, version: PUBLIC_FIGURES_VERSION });
    expect(sent((await w.read()).cases)).toEqual([0]);
    expect(await mine()).toEqual([{ use: "permReviews", on: false, ask: true }]);
    await w.as("older").mutation(api.savedFactUses.answer, { use: "permReviews", yes: false });
    await w.as("older").mutation(api.users.setCountCaseDates, { on: false });
    await w.as("older").mutation(api.users.setCountCaseDates, { on: true, version: PERM_REVIEWS_VERSION });
    expect(await mine()).toEqual([{ use: "permReviews", on: false, ask: false }]);
    expect(sent((await w.read()).cases)).toEqual([0]);
  });

  it("never count for an account whose cases don't, or with the switch off, or by the older rule", async () => {
    const off = await world2({ off: { signup: PERM_REVIEWS_VERSION, profile: { countCaseDates: false }, cases: [CASE] } });
    expect((await off.read()).cases).toEqual([]);
    vi.stubEnv("ASYLUM_WAIT_BESIDE_OPEN", "on");
    const offered = (await off.as("off").query(api.savedFactUses.mine, {})).map((m) => m.use);
    expect(offered).not.toContain("permReviews");
    expect(offered).not.toContain("asylumWait");
    const closed = await world2({ after: { signup: PERM_REVIEWS_VERSION, cases: [CASE] } }, "");
    expect(sent((await closed.read()).cases)).toEqual([0]);
    vi.stubEnv("EARLIER_DATES_OPEN", "on");
    const older = await world2({ older: { profile: { savedFactUses: undefined }, cases: [CASE] } });
    const { cases } = await older.read();
    expect(cases).toHaveLength(1);
    expect(JSON.stringify(cases)).not.toMatch(/2025-03-01|2025-07-10|2025-10-01|2025-10-20|2026-06-01/);
  });
});

describe("the updates saved from a USCIS account", () => {
  const RECEIPT = "IOE0000000000";
  const CASE = { i485FilingDate: "2026-03-01", i485ReceiptNumber: RECEIPT };
  const saved = async (accounts: Record<string, Account>, open = "on") => {
    vi.stubEnv("ACCOUNT_UPDATES_COUNTED_OPEN", open);
    const w = await world(accounts);
    await w.t.run(async (ctx) => {
      for (const userId of Object.values(w.ids)) {
        await ctx.db.insert("uscisAccountReads", {
          userId, receipt: RECEIPT, form: "I-485", status: "Case Was Received", updates: [{ on: "2026-03-04", code: "IAF" }],
          silentAt: ["2026-06-02T02:30:00.000Z"], typed: [{ on: "2026-07-01" }], firstReadAt: 1, readAt: 1,
        });
      }
    });
    return w;
  };
  const updates = (rows: { updates?: unknown }[]) => rows.map((r) => r.updates);
  const ALL = [{ on: "2026-03-04", form: "I-485", code: "IAF" }, { on: "2026-06-01", form: "I-485" }, { on: "2026-07-01", form: "I-485" }];

  it("count as a day, a form and a code, from the start for an account made after the line and after a yes for one before", async () => {
    const after = await saved({ after: { signup: ACCOUNT_UPDATES_VERSION, cases: [CASE] } });
    const { cases } = await after.read();
    expect(updates(cases)).toEqual([ALL]);
    expect(JSON.stringify(cases)).not.toMatch(/IOE|Case Was/);
    const before = await saved({ before: { ...NEW, cases: [CASE] } });
    expect(updates((await before.read()).cases)).toEqual([undefined]);
    await before.as("before").mutation(api.savedFactUses.answer, { use: "accountUpdates", yes: true });
    expect(updates((await before.read()).cases)).toEqual([ALL]);
  });

  it("never count for an asylum case, a case that doesn't hold the receipt, an account whose cases don't count, or with the switch off", async () => {
    const signup = ACCOUNT_UPDATES_VERSION;
    const asylum = await saved({ a: { signup, cases: [{ caseBasis: "asylum", i589FilingDate: "2025-01-02", eadApprovalDate: "2025-08-01", eadReceiptNumber: RECEIPT }] } });
    expect(updates((await asylum.read()).cases)).toEqual([undefined]);
    const other = await saved({ a: { signup, cases: [{ i485FilingDate: "2026-03-01" }] } });
    expect(updates((await other.read()).cases)).toEqual([undefined]);
    const off = await saved({ a: { signup, profile: { countCaseDates: false }, cases: [CASE] } });
    expect((await off.read()).cases).toEqual([]);
    const closed = await saved({ a: { signup, cases: [CASE] } }, "");
    expect(updates((await closed.read()).cases)).toEqual([undefined]);
  });

  it("one case two accounts keep sends each update once, from both", async () => {
    const w = await saved({ firm: { signup: ACCOUNT_UPDATES_VERSION, cases: [CASE] }, client: { signup: ACCOUNT_UPDATES_VERSION, cases: [{ ...CASE, i485BiometricsDate: "2026-04-02" }] } });
    await w.t.run(async (ctx) => {
      const its = (await ctx.db.query("uscisAccountReads").collect()).find((r) => r.userId === w.ids.firm)!;
      await ctx.db.patch(its._id, { typed: [{ on: "2026-08-08", code: "FTA0" }] });
    });
    const { cases } = await w.read();
    expect(cases).toHaveLength(1);
    expect(new Set(updates(cases).flat() as object[]).size).toBe(4);
  });
});
