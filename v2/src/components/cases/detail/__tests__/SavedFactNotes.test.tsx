/**
 * Two notes on a person's own case that use a fact saved for something else: State's visa count for the case's country,
 * and the last day to file an I-730. Each shows only for an account that allows it, and one from before is asked there.
 */
import { render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const account = vi.hoisted(() => ({ mine: [] as { use: string; on: boolean; ask: boolean }[] }));
vi.mock("@/components/cases/useRoadWindow", () => ({ useRoadWindow: () => null, useRoadEstimate: () => ({ window: null, figures: null }) }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
    const name = getFunctionName(ref);
    if (name === "savedFactUses:mine") return account.mine;
    return name === "myRoad:asyleeRelativeOpen" ? true : undefined;
  },
  useMutation: () => vi.fn(),
}));

import { MyCaseDetails } from "../MyCaseDetails";

const fetched = vi.fn(async (_url: string) => ({ ok: false }));
const show = (caseData: Record<string, unknown>) => render(<MyCaseDetails caseId={"case1" as never} caseData={caseData} />);
const answers = { off: [], no: (use: string) => [{ use, on: false, ask: false }], ask: (use: string) => [{ use, on: false, ask: true }], yes: (use: string) => [{ use, on: true, ask: false }] };

beforeEach(() => {
  account.mine = [];
  fetched.mockClear();
  vi.stubGlobal("fetch", fetched);
});

describe("the visa count for the case's country", () => {
  const ABROAD = { caseBasis: "employment", ebCategory: "EB-3", greenCardPath: "consular", caseStatus: "i485", countryOfBirth: "PK" };
  const ASK = { name: "Show how many visas were issued for your country lately?" };
  const read = () => fetched.mock.calls.some(([url]) => String(url).includes("consular-paused-counts"));

  it("is read only after a yes, and asked about only where it would show", () => {
    for (const mine of [answers.off, answers.no("visaCount")]) {
      account.mine = mine;
      const { unmount } = show(ABROAD);
      expect(screen.queryByRole("group", ASK)).toBeNull();
      expect(read()).toBe(false);
      unmount();
    }
    account.mine = answers.ask("visaCount");
    const asked = show(ABROAD);
    expect(screen.getByRole("group", ASK)).toBeInTheDocument();
    expect(read()).toBe(false);
    asked.unmount();
    const inTheUs = show({ ...ABROAD, greenCardPath: "adjustment" });
    expect(screen.queryByRole("group", ASK)).toBeNull();
    inTheUs.unmount();
    account.mine = answers.yes("visaCount");
    show(ABROAD);
    expect(read()).toBe(true);
  });
});

describe("the last day to file an I-730", () => {
  const GRANTED = { caseBasis: "asylum", asylumFilingDate: "2024-01-10", asylumDecisionDate: "2026-06-01", asylumOfficeOutcome: "granted" };
  const ASK = { name: "Show the last day to ask for asylum for your spouse or child?" };
  const day = () => screen.queryAllByText(/June 1, 2028/).length > 0;

  it("shows only after a yes, and is asked about only once there's a grant day to count from", () => {
    for (const mine of [answers.off, answers.no("relativeWindow")]) {
      account.mine = mine;
      const { unmount } = show(GRANTED);
      expect(screen.queryByRole("group", ASK)).toBeNull();
      expect(day()).toBe(false);
      unmount();
    }
    account.mine = answers.ask("relativeWindow");
    const asked = show(GRANTED);
    expect(screen.getByRole("group", ASK)).toBeInTheDocument();
    expect(day()).toBe(false);
    asked.unmount();
    const waiting = show({ ...GRANTED, asylumDecisionDate: undefined, asylumOfficeOutcome: undefined });
    expect(screen.queryByRole("group", ASK)).toBeNull();
    waiting.unmount();
    account.mine = answers.yes("relativeWindow");
    show(GRANTED);
    expect(day()).toBe(true);
  });
});

describe("the email about interviews at the consulate again", () => {
  const WAITING = { caseBasis: "employment", ebCategory: "EB-3", greenCardPath: "consular", caseStatus: "consular", i140ApprovalDate: "2026-02-02", ds260SubmittedDate: "2026-04-01", nvcDocumentarilyCompleteDate: "2026-06-01", consularPost: "london" };
  const ASK = { name: "Email me when people report interviews at my consulate again?" };

  it("is asked about at the consulate step of their own case, while the interview is ahead", () => {
    account.mine = answers.ask("interviewsAgain");
    const asked = show(WAITING);
    expect(screen.getByRole("group", ASK)).toBeInTheDocument();
    asked.unmount();
    for (const facts of [{ consularPost: undefined }, { householdRole: "child" }, { consularInterviewDate: "2026-07-01" }]) {
      const { unmount } = show({ ...WAITING, ...facts });
      expect(screen.queryByRole("group", ASK), JSON.stringify(facts)).toBeNull();
      unmount();
    }
  });
});

describe("the notice that NVC has reached the case's day", () => {
  const AT_NVC = { caseBasis: "employment", ebCategory: "EB-3", greenCardPath: "consular", caseStatus: "consular", i140ApprovalDate: "2026-02-02", ds260SubmittedDate: "2026-04-01", consularPost: "london" };
  const ASK = { name: "Tell me when NVC reaches this case's day?" };

  it("is asked about beside NVC's dates, until the case is documentarily complete", () => {
    account.mine = answers.ask("nvcDay");
    const asked = show(AT_NVC);
    expect(screen.getByRole("group", ASK)).toBeInTheDocument();
    asked.unmount();
    show({ ...AT_NVC, nvcDocumentarilyCompleteDate: "2026-06-01" });
    expect(screen.queryByRole("group", ASK)).toBeNull();
  });
});

describe("the email about a travel proclamation", () => {
  const ABROAD = { caseBasis: "employment", ebCategory: "EB-3", greenCardPath: "consular", caseStatus: "consular", countryOfBirth: "KE" };
  const ASK = { name: "Email me if a travel proclamation adds or removes my country?" };

  it("is asked about by the countries, on their own case that ends at a consulate, whatever the country", () => {
    account.mine = answers.ask("travelBan");
    for (const facts of [{}, { countryOfBirth: undefined, citizenshipCountry: "NG" }]) {
      const { unmount } = show({ ...ABROAD, ...facts });
      expect(screen.getByRole("group", ASK)).toBeInTheDocument();
      unmount();
    }
    for (const facts of [{ greenCardPath: "adjustment" }, { householdRole: "spouse" }, { usEntryDate: "2026-12-20" }, { countryOfBirth: undefined }]) {
      const { unmount } = show({ ...ABROAD, ...facts });
      expect(screen.queryByRole("group", ASK), JSON.stringify(facts)).toBeNull();
      unmount();
    }
  });
});

describe("the reminders after an immigrant visa is issued", () => {
  const ISSUED = { caseBasis: "employment", ebCategory: "EB-3", greenCardPath: "consular", caseStatus: "consular", i140ApprovalDate: "2026-02-02", ds260SubmittedDate: "2026-04-01", consularInterviewDate: "2026-11-20", visaIssuedDate: "2026-12-01" };
  const ASK = { name: "Remind me to pay the immigrant fee and travel before my visa expires?" };

  it("are asked about under the fee and the travel, on the person's own case, until they've entered", () => {
    account.mine = answers.ask("visaIssued");
    const asked = show(ISSUED);
    expect(screen.getByText(/Pay USCIS's immigrant fee online/)).toBeInTheDocument();
    expect(screen.getByRole("group", ASK)).toBeInTheDocument();
    asked.unmount();
    for (const facts of [{ usEntryDate: "2026-12-20" }, { householdRole: "spouse" }, { visaIssuedDate: undefined }]) {
      const { unmount } = show({ ...ISSUED, ...facts });
      expect(screen.queryByRole("group", ASK), JSON.stringify(facts)).toBeNull();
      unmount();
    }
    account.mine = answers.no("visaIssued");
    show(ISSUED);
    expect(screen.queryByRole("group", ASK)).toBeNull();
  });
});
