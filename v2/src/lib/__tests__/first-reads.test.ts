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
    expect(await ask(api.cases.get)).toBeNull();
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
