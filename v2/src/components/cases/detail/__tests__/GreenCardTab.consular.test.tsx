/**
 * A case's consular steps on its green card tab: every date the person typed, in State's order, and, once the Privacy
 * Policy names the consulate (CONSULAR_DETAILS_OPEN), the case's own interview estimate: the post's scheduling month
 * against the month the case became documentarily complete (src/lib/consular/interviewEstimate.ts).
 */
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CaseDetailData } from "../case-detail-types";

const flag = vi.hoisted(() => ({ open: false }));
vi.mock("@/lib/perm", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/perm")>();
  return {
    ...real,
    get CONSULAR_DETAILS_OPEN() {
      return flag.open;
    },
  };
});
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: vi.fn(() => undefined),
  useMutation: vi.fn(() => vi.fn()),
}));

import { GreenCardTab } from "../GreenCardTab";

const consular = (extra: Partial<CaseDetailData> = {}): CaseDetailData =>
  ({
    _id: "k577zsgc2hqkypgjp070hhnh458g4dyg",
    employerName: "Acme",
    positionTitle: "Engineer",
    caseStatus: "consular",
    progressStatus: "filed",
    ebCategory: "EB-2",
    countryOfBirth: "IN",
    greenCardPath: "consular",
    eta9089FilingDate: "2023-08-01",
    i140ApprovalDate: "2024-09-01",
    nvcReceivedDate: "2024-10-01",
    nvcWelcomeLetterDate: "2024-10-03",
    nvcFeesPaidDate: "2024-10-10",
    ds260SubmittedDate: "2024-11-01",
    nvcDocumentarilyCompleteDate: "2025-03-10",
    consularInterviewLetterDate: "2025-06-02",
    ...extra,
  }) as unknown as CaseDetailData;

/** Text that KeepWhole splits into pieces, matched whole. */
const whole = (text: string) => screen.getAllByText((_, el) => el?.textContent === text)[0]!;

const SCHEDULING = {
  ok: true,
  name: "Mumbai",
  pausedSince: null,
  readings: {
    employment: [
      { asOf: "2026-08-01", month: "2025-01" },
      { asOf: "2026-09-01", month: "2025-02" },
      { asOf: "2026-10-01", month: "2025-04" },
    ],
    family: [],
    immediate: [],
  },
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) =>
    String(url).startsWith("/api/consular-scheduling")
      ? new Response(JSON.stringify(SCHEDULING), { status: 200 })
      : new Response(JSON.stringify({ ok: false }), { status: 404 }),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  flag.open = false;
  vi.unstubAllGlobals();
});

const scheduled = () => fetchMock.mock.calls.filter(([u]) => String(u).startsWith("/api/consular-scheduling"));

describe("a consular case's green card tab", () => {
  it("shows every National Visa Center step and the interview letter the person typed", () => {
    render(<GreenCardTab caseData={consular()} />);
    expect(whole("NVC welcome letter")).toBeInTheDocument();
    expect(whole("NVC fees paid")).toBeInTheDocument();
    expect(whole("Documentarily complete (DQ)")).toBeInTheDocument();
    expect(whole("Interview letter")).toBeInTheDocument();
    expect(screen.getByText("Mar 10, 2025")).toBeInTheDocument();
  });

  it("shows a 221(g) only when the case has one", () => {
    render(<GreenCardTab caseData={consular({ consularInterviewDate: "2025-07-01", consularAdminProcessingDate: "2025-07-01" })} />);
    expect(whole("221(g) administrative processing began")).toBeInTheDocument();
  });

  it("asks for no consulate and reads no schedule while the policy doesn't name the consulate", () => {
    render(<GreenCardTab caseData={consular()} />);
    expect(screen.queryByText("Post (US embassy or consulate)")).not.toBeInTheDocument();
    expect(screen.queryByText("NVC should schedule your interview")).not.toBeInTheDocument();
    expect(scheduled()).toEqual([]);
  });
});

const NVC = {
  readings: [
    { asOf: "2026-12-21", createdThrough: "2026-12-14", reviewedThrough: "2026-10-08", creationLagDays: 7, reviewLagDays: 74 },
    { asOf: "2026-11-23", createdThrough: "2026-11-01", reviewedThrough: "2026-09-14", creationLagDays: 22, reviewLagDays: 70 },
  ],
};
const beforeReview = { nvcDocumentarilyCompleteDate: undefined, consularInterviewLetterDate: undefined };

describe("a consular case waiting on the National Visa Center", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-24T17:00:00Z"));
    fetchMock.mockImplementation(async (url: string) => new Response(JSON.stringify(String(url).startsWith("/api/nvc-times") ? NVC : SCHEDULING), { status: 200 }));
  });
  afterEach(() => vi.useRealTimers());

  it("says when NVC should reach its DS-260's day, with no consulate saved, and sends no day to the site", async () => {
    render(<GreenCardTab caseData={consular({ ...beforeReview, ds260SubmittedDate: "2026-11-01" })} />);
    const card = screen.getByRole("region", { name: "At the National Visa Center" });
    await waitFor(() => expect(card).toHaveTextContent("NVC should reach documents sent November 1, 2026 about January 14, 2027."));
    expect(card).toHaveTextContent("4 days slower than a month ago");
    expect(screen.getByRole("link", { name: /Try another day/ })).toHaveAttribute("href", "/nvc-processing-times#yours");
    expect(fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("nvc"))).toEqual(["/api/nvc-times"]);
  });

  it("says NVC has reached it, and goes back to the interview once the case is complete", async () => {
    const { unmount } = render(<GreenCardTab caseData={consular({ ...beforeReview, ds260SubmittedDate: "2026-10-08" })} />);
    await waitFor(() => expect(screen.getByRole("region", { name: "At the National Visa Center" })).toHaveTextContent("NVC has reached documents sent October 8, 2026."));
    unmount();
    render(<GreenCardTab caseData={consular({ ds260SubmittedDate: "2026-10-08", nvcDocumentarilyCompleteDate: "2026-12-22", consularInterviewLetterDate: undefined })} />);
    expect(screen.queryByRole("region", { name: "At the National Visa Center" })).toBeNull();
  });

  it("says it can't read the dates, never that there's nothing", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 503 }));
    render(<GreenCardTab caseData={consular({ ...beforeReview, ds260SubmittedDate: "2026-11-01" })} />);
    expect(await screen.findByText(/National Visa Center.s dates couldn.t be read just now/)).toBeInTheDocument();
  });
});

describe("a consular case's own interview estimate, once the consulate is kept", () => {
  it("reads the post's schedule and sets the case's documentarily complete month against it", async () => {
    flag.open = true;
    render(<GreenCardTab caseData={consular({ consularPost: "mumbai" } as Partial<CaseDetailData>)} />);
    await waitFor(() => expect(scheduled().length).toBe(1));
    expect(String(scheduled()[0]![0])).toBe("/api/consular-scheduling?post=mumbai");
    expect(await screen.findByText("NVC should schedule your interview")).toBeInTheDocument();
    // March 2025 is in or before April 2025, the month NVC is scheduling employment cases for at Mumbai.
    expect(screen.getByText("Being scheduled now")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mumbai" })).toHaveAttribute("href", "/consular-posts/mumbai");
  });

  it("says what it needs when the case has a consulate but no documentarily complete date", () => {
    flag.open = true;
    render(<GreenCardTab caseData={consular({ consularPost: "mumbai", nvcDocumentarilyCompleteDate: undefined } as Partial<CaseDetailData>)} />);
    expect(
      whole("Add the day the case was documentarily complete in the case form to see when NVC should schedule the interview."),
    ).toBeInTheDocument();
    expect(scheduled()).toEqual([]);
  });

  it("says it can't read the schedule, never an empty estimate", async () => {
    flag.open = true;
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ ok: false }), { status: 503 }));
    render(<GreenCardTab caseData={consular({ consularPost: "mumbai" } as Partial<CaseDetailData>)} />);
    expect(await screen.findByText(/consulate.s scheduling couldn.t be read just now/)).toBeInTheDocument();
  });

  it("answers a 221(g)'s wait instead of the interview's, until the visa comes", async () => {
    flag.open = true;
    const hold = "12 people reported a 221(g) at this consulate.";
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ ...SCHEDULING, hold }), { status: 200 }));
    const held = { consularPost: "mumbai", consularInterviewDate: "2026-12-01", consularAdminProcessingDate: "2026-12-01" };
    const { unmount } = render(<GreenCardTab caseData={consular(held)} />);
    const card = screen.getByRole("region", { name: "Your interview" });
    await waitFor(() => expect(card).toHaveTextContent(`The 221(g) began on December 1, 2026. ${hold}`));
    expect(screen.getByRole("link", { name: "How long a 221(g) lasts, and what to do" })).toHaveAttribute("href", "/221g-administrative-processing");
    unmount();
    render(<GreenCardTab caseData={consular({ ...held, visaIssuedDate: "2026-12-10" })} />);
    expect(screen.getByRole("region", { name: "Your interview" })).not.toHaveTextContent("221(g) began");
  });
});
