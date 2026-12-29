/**
 * Every kind of case, kept two ways: by the person it's about and by a firm for its client. The same facts, saved
 * through the app stage by stage, must give the same status, steps, numbers and dates on both sides. Then the firm
 * shares it: the kinds a client may read show the client the firm's own steps, and the kinds kept to the account alone
 * are refused before anything is written or sent.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext } from "../../test-utils/convex";
import { finishScheduledNow, settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { myCaseRoad } from "../../src/lib/myCase/road";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { OWN_CASE_ROLE } from "../lib/audience";
import { CLIENT_CASE_FIELDS } from "../lib/clientCaseLinks";
import { FIRM_ROAD_NOT_SHARED } from "../lib/firmRoads";
import { CASE_BASES, PERSONAL_ONLY_BASES, type CaseBasis } from "../lib/perm/greenCard";
import { caseRoadView } from "../lib/road/caseRoadView";
import { SWITCHED_ROADS } from "../lib/roadSwitches";
import { buildDefaultProfile } from "../lib/userDefaults";

type Facts = Record<string, string | boolean>;

/** What each kind of case learns, in the order it learns it: filed, then what comes before a decision, then the decision. */
const STAGES: Record<CaseBasis, readonly Facts[]> = {
  employment: [
    { pwdFilingDate: "2024-01-08", pwdDeterminationDate: "2024-07-08" },
    { ebCategory: "EB-3-professional", greenCardPath: "adjustment", i140FilingDate: "2025-02-03", i140ReceiptNumber: "IOE0000000001" },
    { i140ApprovalDate: "2025-06-02", i485FilingDate: "2025-07-07", i485ReceiptNumber: "IOE0000000002", eadFilingDate: "2025-07-07" },
    { i485ApprovalDate: "2026-06-01" },
  ],
  family: [
    { familyCategory: "IR", i130FilingDate: "2025-01-06", i130ReceiptNumber: "IOE0000000003" },
    { greenCardPath: "adjustment", i130ApprovalDate: "2025-06-02", i485FilingDate: "2025-07-07" },
    { i485InterviewDate: "2026-04-06", i485DenialDate: "2026-05-04" },
  ],
  asylum: [
    { i589FilingDate: "2024-01-08", i589ReceiptNumber: "IOE0000000004" },
    { eadFilingDate: "2024-06-10", asylumInterviewDate: "2025-01-06" },
    { asylumDecisionDate: "2025-02-03", apFilingDate: "2025-03-03", apReceiptNumber: "IOE0000000013" },
    { apApprovalDate: "2025-08-04", i485FilingDate: "2026-02-09" },
  ],
  tps: [
    { i821FilingDate: "2025-05-05", i821ReceiptNumber: "IOE0000000005", eadFilingDate: "2025-05-05" },
    { i821BiometricsDate: "2025-06-02", i821ApprovalDate: "2025-11-03" },
  ],
  daca: [
    { i821dFilingDate: "2025-05-05", i821dReceiptNumber: "IOE0000000006" },
    { i821dApprovalDate: "2025-09-08", dacaExpirationDate: "2027-09-07" },
  ],
  n400: [
    { n400FilingDate: "2025-05-05", n400ReceiptNumber: "IOE0000000007" },
    { n400BiometricsDate: "2025-06-02", n400InterviewDate: "2025-12-01" },
    { n400ApprovalDate: "2025-12-01", n400OathDate: "2026-01-12" },
  ],
  o1: [
    { o1FilingDate: "2025-05-05", o1ReceiptNumber: "IOE0000000008" },
    { o1RfeIssuedDate: "2025-06-02", o1RfeResponseDate: "2025-07-07" },
    { o1ApprovalDate: "2025-08-04", o1ValidFromDate: "2025-08-11", o1ValidUntilDate: "2028-08-10" },
  ],
  opt: [
    { optCategory: "c3b", optFilingDate: "2025-03-03", optReceiptNumber: "IOE0000000009" },
    { optApprovalDate: "2025-05-05", optStartDate: "2025-06-02", optEndDate: "2026-06-01" },
  ],
  i751: [
    { i751FilingDate: "2025-03-03", i751ReceiptNumber: "IOE0000000010", conditionalCardEndDate: "2025-05-05" },
    { i751BiometricsDate: "2025-04-07", i751ApprovalDate: "2026-04-06" },
  ],
  h4: [
    { h4FilingDate: "2025-03-03", h4ReceiptNumber: "IOE0000000011" },
    { h4DenialDate: "2025-09-08" },
  ],
  k1: [
    { k1FilingDate: "2025-01-06", k1ReceiptNumber: "IOE0000000012" },
    { k1ApprovalDate: "2025-08-04", k1InterviewDate: "2025-12-01", k1VisaIssuedDate: "2025-12-08" },
    { k1EntryDate: "2026-01-12", k1MarriageDate: "2026-02-02" },
  ],
  other: [
    { otherFilingDate: "2025-03-03", otherReceiptNumber: "IOE0000000014" },
    { otherBiometricsDate: "2025-04-07", otherApprovalDate: "2026-04-06" },
  ],
};

const CLIENT_ADDRESS = "client@clients.example";
let sent: { text?: string }[] = [];

beforeEach(() => {
  sent = [];
  vi.stubEnv("FIRM_ROADS_OPEN", "on");
  for (const { code } of Object.values(SWITCHED_ROADS)) vi.stubEnv(`${code}_ROAD`, "on");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-secret-for-both-sides");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: { body?: string }) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.hostname !== "api.resend.com") throw new Error(`unexpected fetch ${url.href}`);
      sent.push(JSON.parse(init?.body ?? "{}") as { text?: string });
      return new Response(JSON.stringify({ id: "sent" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
});
afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type T = ReturnType<typeof trackedTestContext>;
type Account = Awaited<ReturnType<typeof createAuthenticatedContext>>;

async function confirmAddress(t: T, userId: Id<"users">, email?: string) {
  await t.run(async (ctx) => {
    if (email) await ctx.db.patch(userId, { email });
    const address = (await ctx.db.get(userId))!.email!;
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: address, emailVerified: address });
  });
}

/** One case as a side's page reads it: its status, the steps along its top, and each step's state, numbers and dates. */
const shown = (c: object) => {
  const { caseStatus, progressStatus } = c as { caseStatus: string; progressStatus: string };
  return { caseStatus, progressStatus, strip: caseRoadView(c as never), steps: myCaseRoad(c as never).steps };
};

/** The steps with only what a client's account may read of them. */
const clientSteps = (c: object) => {
  const may = new Set<string>(CLIENT_CASE_FIELDS);
  return myCaseRoad(c as never).steps.map((s) => ({
    key: s.key,
    state: s.state,
    facts: [...s.numbers, ...s.dates].filter((f) => may.has(f.field)).map((f) => [f.field, f.value]),
  }));
};

/** The filled facts on the firm's steps that a client's account is never handed. */
const keptFromClient = (c: object) => {
  const may = new Set<string>(CLIENT_CASE_FIELDS);
  return myCaseRoad(c as never).steps.flatMap((s) => [...s.numbers, ...s.dates]).filter((f) => f.value !== null && !may.has(f.field)).map((f) => f.field);
};

// A case on another form is made naming it, so the days that follow are its own.
const make = (who: Account, caseBasis: CaseBasis) => who.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis, ...(caseBasis === "other" ? { otherForm: "i90" } : {}) });

describe.each(CASE_BASES)("a %s case, the person's own and a firm's for its client", (basis) => {
  it("reads the same on both sides at every stage", async () => {
    const t = trackedTestContext();
    const person = await createAuthenticatedContext(t, "Person");
    const firm = await createAuthenticatedContext(t, "Firm");
    await t.run((ctx) => ctx.db.insert("userProfiles", { ...buildDefaultProfile(person.userId), jobTitle: OWN_CASE_ROLE }));
    const own = await make(person, basis);
    const kept = await make(firm, basis);
    const seen = new Set<string>();
    let facts: Facts = {};
    for (const stage of STAGES[basis]) {
      facts = { ...facts, ...stage };
      await person.mutation(api.cases.update, { id: own, ...stage });
      await firm.mutation(api.cases.update, { id: kept, ...stage });
      const mine = (await person.query(api.cases.get, { id: own }))!;
      const theirs = (await firm.query(api.cases.get, { id: kept }))!;
      expect(mine).toMatchObject({ caseBasis: basis, ...facts });
      expect(theirs).toMatchObject({ caseBasis: basis, ...facts });
      expect(shown(theirs)).toEqual(shown(mine));
      seen.add(JSON.stringify(myCaseRoad(theirs as never).steps.map((s) => s.state)));
    }
    // The stages moved the steps, so the two sides were compared at different places on the road.
    expect(seen.size).toBeGreaterThan(1);
    await finishScheduledNow(t);
  });

  it(PERSONAL_ONLY_BASES.has(basis) ? "can't be shared with the client, and nothing is written or sent" : "shows the client the firm's own steps", async () => {
    const t = trackedTestContext();
    const firm = await createAuthenticatedContext(t, "Firm");
    const client = await createAuthenticatedContext(t, "Client");
    await confirmAddress(t, firm.userId);
    await confirmAddress(t, client.userId, CLIENT_ADDRESS);
    const caseId = await make(firm, basis);
    const [first, ...rest] = STAGES[basis];
    await firm.mutation(api.cases.update, { id: caseId, ...first });
    const invited = await firm.action(api.clientCaseLinks.invite, { caseId, email: CLIENT_ADDRESS });
    if (PERSONAL_ONLY_BASES.has(basis)) {
      expect(invited).toEqual({ ok: false, message: FIRM_ROAD_NOT_SHARED });
      expect(sent).toEqual([]);
      expect(await t.run((ctx) => ctx.db.query("clientCaseLinks").collect())).toEqual([]);
      return;
    }
    expect(invited).toEqual({ ok: true, sent: true });
    const key = /#(pcl_[A-Za-z0-9]{40})/.exec(sent[0]?.text ?? "")![1]!;
    await client.mutation(api.clientCaseLinks.accept, { key });
    const [link] = await client.query(api.clientCaseLinks.sharedWithMe, {});
    for (const stage of [{}, ...rest]) {
      if (Object.keys(stage).length > 0) await firm.mutation(api.cases.update, { id: caseId, ...stage });
      const theirs = (await firm.query(api.cases.get, { id: caseId }))!;
      const view = (await client.query(api.clientCaseLinks.sharedCase, { linkId: link!.linkId }))!.case;
      expect(clientSteps(view)).toEqual(clientSteps(theirs));
      // Every number and date of these stages is one the client may read, so none is quietly missing from their page.
      expect(keptFromClient(theirs)).toEqual([]);
      expect(caseRoadView(view as never)).toEqual(caseRoadView(theirs as never));
      expect({ status: view.caseStatus, progress: view.progressStatus }).toEqual({ status: theirs.caseStatus, progress: theirs.progressStatus });
    }
    await finishScheduledNow(t);
  });
});
