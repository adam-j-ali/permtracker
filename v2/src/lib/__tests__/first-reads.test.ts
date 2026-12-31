import { globSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";

import { api } from "@convex/_generated/api";

vi.mock("server-only", () => ({}));
const request = { token: undefined as string | undefined, dest: "document" as string | null };
vi.mock("next/headers", () => ({ headers: async () => new Headers(request.dest ? { "sec-fetch-dest": request.dest } : {}) }));
vi.mock("@convex-dev/auth/nextjs/server", () => ({ convexAuthNextjsToken: async () => request.token }));
const fetchQuery = vi.fn();
vi.mock("convex/nextjs", () => ({ fetchQuery: (...args: unknown[]) => fetchQuery(...args) }));

import { casesTable } from "@convex/lib/casesTable";
import { calculateNextAction, calculateNextDeadline } from "@/components/cases/detail/next-up-section.utils";
import { workVisaLines } from "@/components/cases/detail/WorkVisaSteps";
import { caseHeading } from "@/components/cases/detail/CaseHeader";
import { caseHiddenTabs } from "@/components/cases/detail/CaseDetailTabs";
import { caseRoadView, formOfStep, needsStepFigures, nowStepLabel } from "@/lib/caseRoadView";
import { caseStepInputOf } from "@/lib/caseStepEstimate";
import { myCaseRoad } from "@/lib/myCase/road";
import { stepAskQuery } from "@/lib/greenCard/stepAsk";
import { lineKeyOf } from "@/lib/visaAvailability";
import { travelDocumentOnAsylum, workPermitOnAsylum } from "@convex/lib/perm/greenCard";
import { roadDeadlines } from "@/lib/greenCard/doNow";
import { caseRoadOf, caseTypeOf, petitionFormOf, shownProgress, workVisaDeadlines } from "@/lib/perm";
import { caseSubtitle } from "@convex/lib/caseLabel";
import { MOST_CHARS, readFirstScreen } from "../firstReads";
import { DRAWN } from "../firstReadFields";
import { firstReadKey, firstValue, spendFirstRead, type FirstReads } from "../firstReadKey";

const ask = (...queries: Parameters<typeof readFirstScreen>[0]["managing"]) => readFirstScreen({ managing: queries, waiting: [api.cases.list, api.caseReceipts.mine, api.emailPrefs.mine] });
const read = () => ask(api.cases.list);
vi.mock("@/lib/db/stepFigures", () => ({ readStepFigures: async () => null }));
const listKey = firstReadKey(getFunctionName(api.cases.list));
type Query = Parameters<typeof getFunctionName>[0];
/** Each token answers only its own account's words. */
const answer = (cases: (token: string) => unknown) => async (q: Query, _a: unknown, { token }: { token: string }) => {
  const name = getFunctionName(q);
  if (name === "users:currentUser") return { _id: `user-of-${token}` };
  return name === "cases:list" ? cases(token) : {};
};

describe("a signed-in page's first reads", () => {
  beforeEach(() => {
    request.token = "token-a";
    request.dest = "document";
    fetchQuery.mockReset();
    fetchQuery.mockImplementation(answer((token) => [{ isSample: `answer to ${token}` }]));
  });

  it("reads each request with that request's own session, and keeps nothing between requests", async () => {
    expect(await read()).toMatchObject({ owner: "user-of-token-a", values: { [listKey]: [{ isSample: "answer to token-a" }] } });
    request.token = "token-b";
    expect(await read()).toMatchObject({ owner: "user-of-token-b", values: { [listKey]: [{ isSample: "answer to token-b" }] } });
    request.token = undefined;
    expect(await read()).toBeNull();
  });

  it("reads nothing for a move inside the app", async () => {
    request.dest = "empty";
    expect(await read()).toBeNull();
    expect(fetchQuery).not.toHaveBeenCalled();
  });

  it("writes only what the first screen draws: no client's detail, no key to the person's Google account or devices", async () => {
    const person = { _id: "u", _creationTime: 1, name: "Pat", email: "pat@example.test", phone: "555" };
    const profile = { _id: "p", _creationTime: 1, jobTitle: "Attorney", googleAccessToken: "a", googleRefreshToken: "r", googleEmail: "e", pushSubscription: "s" };
    fetchQuery.mockImplementation(async (q: Query) => {
      const name = getFunctionName(q);
      return name === "users:currentUser" ? person : name === "users:currentUserProfile" ? profile : [{ isSample: false, employerName: "Acme", notes: ["n"], employerFein: "12-3456789" }];
    });
    expect((await read())?.values).toEqual({
      [firstReadKey("users:currentUser")]: { _id: "u", _creationTime: 1, name: "Pat" },
      [firstReadKey("users:currentUserProfile")]: { _id: "p", _creationTime: 1, jobTitle: "Attorney" },
      [listKey]: [{ isSample: false }],
    });
  });

  it("leaves out an answer too long to be worth writing into a page", async () => {
    fetchQuery.mockImplementation(answer(() => Array.from({ length: MOST_CHARS / 10 }, () => ({ isSample: false }))));
    expect((await read())?.values).not.toHaveProperty(listKey);
  });

  it("refuses a query nobody has said the drawn fields of", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await ask(api.dashboard.getRecentActivity)).toBeNull();
  });

  it("cuts a waiting person's answers to what their home draws: no FEIN, note, description or address", async () => {
    const rfe = { id: "1", receivedDate: "2026-01-02", responseDueDate: "2026-04-01", createdAt: 1, title: "t", description: "d", notes: "n" };
    const kase = { _id: "c", caseNumber: "G-100", employerFein: "12-3456789", notes: ["n"], documents: [{ url: "u" }], jobDescription: "j", rfeEntries: [rfe] };
    const answers: Record<string, unknown> = {
      "users:currentUser": { _id: "u", email: "pat@example.test" },
      "users:currentUserProfile": { jobTitle: "Myself, waiting", createdAt: Date.now(), googleRefreshToken: "r" },
      "cases:list": [kase],
      "caseReceipts:mine": { verified: true, canWatch: true, email: "pat@example.test", receipts: [{ receipt: "IOE1", caseLabel: "Acme" }], followed: [] },
      "emailPrefs:mine": { email: "pat@example.test", caseAlerts: [{ id: "a", caseNumber: "G-100", confirmed: true, active: true }] },
    };
    fetchQuery.mockImplementation(async (q: Query) => answers[getFunctionName(q)]);
    const sent = (await read())?.values;
    expect(sent?.[listKey]).toEqual([{ _id: "c", caseNumber: "G-100", rfeEntries: [{ id: "1", receivedDate: "2026-01-02", responseDueDate: "2026-04-01", createdAt: 1 }] }]);
    expect(JSON.stringify(sent)).not.toMatch(/example\.test|12-3456789|googleRefreshToken|caseLabel/);
  });

  it("has a decision about every field a case can hold: sent to its waiting owner's own home, or held back", () => {
    const held = [
      "userId", "internalCaseNumber", "employerFein", "socCode", "socTitle", "offeredWageAmount", "pwdWageAmount", "pwdWageLevel",
      "sundayAdNewspaper", "sundayAdJournalName", "recruitmentNotes", "recruitmentApplicantsCount", "recruitmentSummaryCustom",
      "premiumRemindersSent", "inquiryReminders", "assignedTo", "noticesTold", "nvcDaysTold", "citizenshipCountry", "priorityLevel",
      "isFavorite", "isPinned", "notes", "tags", "jobDescriptionPositionTitle", "jobDescription", "jobDescriptionTemplateId",
      "calendarEventIds", "calendarSyncEnabled", "showOnTimeline", "documents", "markedAsDuplicateAt", "closureReason", "closedAt",
      "closureHintFor", "createdAt", "updatedAt", "deletedAt", "earlyReminderFor",
    ];
    const sent = Object.keys(DRAWN.waiting["cases:list"] as object);
    expect(Object.keys(casesTable.validator.fields).filter((f) => !sent.includes(f) && !held.includes(f))).toEqual([]);
    expect(sent.filter((f) => held.includes(f))).toEqual([]);
  });

  it("sends nothing while the account's screen mask is on", async () => {
    fetchQuery.mockImplementation(async (q: Query) => (getFunctionName(q) === "users:currentUser" ? { _id: "u" } : { privacyModeEnabled: true }));
    expect(await read()).toBeNull();
  });

  it("answers nothing for a session that ended, an expired one, a failed read or a slow one", async () => {
    fetchQuery.mockImplementation(async (q: Query) => (getFunctionName(q) === "users:currentUser" ? null : []));
    expect(await read()).toBeNull();
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchQuery.mockRejectedValue(new Error("Token expired"));
    expect(await read()).toBeNull();
    vi.useFakeTimers();
    fetchQuery.mockReturnValue(new Promise(() => {}));
    const slow = read();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await slow).toBeNull();
    vi.useRealTimers();
  });
});

const T = "2026-03-01";
/** Everything the case page's opening works out from a case. */
function view(c: never, mine: boolean) {
  const kind = caseTypeOf(c);
  const na = (fn: () => unknown) => { try { return fn() ?? null; } catch (e) { return String(e); } };
  return JSON.stringify([
    na(() => caseHeading(c, mine)), na(() => caseSubtitle(c)), na(() => (mine ? nowStepLabel(c) : null)),
    na(() => (mine ? null : shownProgress(c, T))), na(() => caseHiddenTabs(caseRoadOf(c), kind, mine)), na(() => petitionFormOf(c)),
    kind !== "green-card" ? [na(() => workVisaLines({ ...(c as object), caseType: kind } as never, T)), na(() => workVisaDeadlines({ ...(c as object), caseType: kind } as never, T))]
      : mine ? [na(() => roadDeadlines(c, T))]
      : [na(() => { const a = calculateNextAction(c); return a && [a.action, a.description]; }), na(() => calculateNextDeadline(c)), na(() => caseRoadView(c))],
    mine ? na(() => caseRoadView(c).map((s) => [s.id, s.state])) : null,
    // And what a person's own answer card is worked from: the road, the figures and bulletin line asked for, the dates.
    mine
      ? [
          na(() => myCaseRoad(c).steps.map((s) => [s.key, s.state, s.title, s.date])), na(() => needsStepFigures(c)), na(() => lineKeyOf(c)),
          na(() => stepAskQuery((c as { i485FieldOffice?: unknown }).i485FieldOffice, (c as { caseBasis?: unknown }).caseBasis, c)),
          // DOL's own steps have their own card, so its two numbers count here only as held or not.
          na(() => ({ ...caseStepInputOf(c, null, T), pwdCaseNumber: null, eta9089CaseNumber: null })), (c as { watchEnabled?: unknown }).watchEnabled, na(() => formOfStep(c, "i485")), na(() => [workPermitOnAsylum(c), travelDocumentOnAsylum(c)]),
        ]
      : null,
  ]);
}

let seed = 991;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const pick = <X,>(xs: X[]) => xs[Math.floor(rnd() * xs.length)]!;
type J = { type: string; value?: unknown };
function gen(name: string, j: J): unknown {
  if (j.type === "literal") return j.value;
  if (j.type === "union") return gen(name, pick(j.value as J[]));
  if (j.type === "object") return Object.fromEntries(Object.entries(j.value as Record<string, { fieldType: J; optional: boolean }>).filter(([, f]) => !f.optional || rnd() < 0.6).map(([k, f]) => [k, gen(k, f.fieldType)]));
  if (j.type === "array") return Array.from({ length: pick([1, 2]) }, () => gen(name, j.value as J));
  if (j.type === "boolean") return rnd() < 0.5;
  if (j.type === "number") return Math.floor(rnd() * 100);
  if (j.type === "null") return null;
  if (/Date|Opens|Closes|On$|date$/i.test(name)) return new Date(Date.UTC(2026, 2, 1) + Math.floor((rnd() - 0.6) * 900) * 86400000).toISOString().slice(0, 10);
  if (name === "i94ExpirationDate") return T;
  return pick(["x", "EB-2", "I-140", "consular", "adjustment", "PENDING"]);
}


describe("a case page's opening", () => {
  const opening = async (kase: Record<string, unknown>) => {
    fetchQuery.mockImplementation(async (q: Query) => (getFunctionName(q) === "users:currentUser" ? { _id: "u" } : getFunctionName(q) === "cases:get" ? kase : {}));
    const got = await readFirstScreen({ managing: [api.cases.get], waiting: [api.cases.get] }, { "cases:get": { id: "c" } });
    return got?.values[firstReadKey("cases:get", { id: "c" })] as Record<string, unknown>;
  };
  beforeEach(() => {
    request.token = "token-a";
    request.dest = "document";
  });

  it("reads the same from what travels as from the whole case, on every kind of case and both sides", async () => {
    const defs = (casesTable.validator as unknown as { json: { value: Record<string, { fieldType: J }> } }).json.value;
    for (let i = 0; i < 400; i++) {
      const density = pick([0.1, 0.3, 0.6]);
      const kase: Record<string, unknown> = { _id: "c", _creationTime: 1 };
      for (const [f, def] of Object.entries(defs)) if (f !== "deletedAt" && (/^case(Status|Basis|Type)$|^progressStatus$/.test(f) ? rnd() < 0.9 : rnd() < density)) kase[f] = gen(f, def.fieldType);
      const sent = await opening(kase);
      for (const mine of [false, true]) expect(view(sent as never, mine)).toBe(view(kase as never, mine));
    }
  });

  it("says only that a firm has a team, never who is on it", async () => {
    fetchQuery.mockImplementation(async (q: Query) => (getFunctionName(q) === "users:currentUser" ? { _id: "u" } : getFunctionName(q) === "teamCases:people" ? { me: "u", people: [{ id: "u", name: "Pat" }] } : {}));
    const got = await readFirstScreen({ managing: [api.teamCases.people], waiting: [] }, { "teamCases:people": { caseId: "c" } });
    expect(got?.values[firstReadKey("teamCases:people", { caseId: "c" })]).toEqual({ people: "set" });
  });

  it("carries no tax number, note, document, wage, job description or person's id, and only that a number is held", async () => {
    const sent = await opening({
      _id: "c", userId: "u9", assignedTo: "u8", employerName: "Acme", employerFein: "12-3456789", notes: [{ content: "private words" }],
      documents: [{ name: "passport.pdf" }], jobDescription: "duties", pwdWageAmount: 100000, offeredWageAmount: 120000, internalCaseNumber: "M-1",
      recruitmentNotes: "private words", i485ReceiptNumber: "IOE0000000001", eta9089CaseNumber: "G-100-00000-000000",
    });
    expect(sent).toEqual({ _id: "c", employerName: "Acme", recruitmentNotes: "set", i485ReceiptNumber: "set", eta9089CaseNumber: "set" });
  });
});

describe("when a first read may be shown", () => {
  const reads = (): FirstReads => ({ owner: "a", day: "2026-01-01", values: { k: "A's cases" } });

  it("only to the person it was read for, and never to nobody", () => {
    const r = reads();
    expect(firstValue(r, "k", undefined)).toBe("A's cases");
    expect(firstValue(r, "k", "a")).toBe("A's cases");
    expect(firstValue(r, "k", "b")).toBeUndefined();
    expect(firstValue(r, "k", null)).toBeUndefined();
  });

  it("never again once its live answer has arrived, or once sign-out has begun", () => {
    const answered = reads();
    spendFirstRead(answered, "k");
    expect(firstValue(answered, "k", "a")).toBeUndefined();
    const left = reads();
    spendFirstRead(left);
    expect(firstValue(left, "k", "a")).toBeUndefined();
  });
});

describe("a page carrying a person's first reads", () => {
  it("is rendered for each request", () => {
    const carrying = globSync("src/app/**/page.tsx").filter((f) => readFileSync(f, "utf8").includes("readFirstScreen("));
    expect(carrying.length).toBeGreaterThan(0);
    for (const file of carrying) expect(readFileSync(file, "utf8"), file).toContain('export const dynamic = "force-dynamic"');
  });
});
