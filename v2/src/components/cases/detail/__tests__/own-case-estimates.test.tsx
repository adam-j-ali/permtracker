/**
 * What a person's own case page says for the kinds of case a test account rarely has: a K-1, an O-1, an I-751 or an
 * H-4 status waiting on USCIS, an I-485 based on asylum, an I-130 with an interview, and the last day after an H-1B
 * job ends. Drawn by the page's own component from the figures /api/step-estimates sends.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { getFunctionName } from "convex/server";

const on = vi.hoisted(() => ({ value: [] as string[] }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => (on.value.includes(getFunctionName(ref)) ? true : undefined),
  useMutation: () => vi.fn(async () => null),
}));

import { MyCaseDetails } from "../MyCaseDetails";
import { WorkVisaOverview } from "../WorkVisaOverview";

const time = (n: number) => ({ min: n, max: n, postedOn: "2026-12-15", where: "Service Center Operations" });
const none = { official: null, sampled: null, reported: null };
const FIGURES = {
  ok: true,
  steps: { i485: { official: time(11), sampled: null, reported: null }, ead: none },
  k1: time(10),
  o1: time(4),
  i751: time(21),
  h4Stay: time(5),
  // The asylum row beside the two an asylum case must never read.
  i485Posted: { "131B": time(36), "131A": time(60), "131A-FAM": time(72) },
};

beforeEach(() => {
  on.value = [];
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T17:00:00Z") });
  vi.stubGlobal("fetch", vi.fn(async (url: string) =>
    String(url).startsWith("/api/step-estimates") ? new Response(JSON.stringify(FIGURES), { status: 200 }) : new Response("{}", { status: 503 }),
  ));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const show = (c: object) => render(<MyCaseDetails caseId={"x" as never} caseData={{ _id: "x", caseStatus: "i485", ownCase: true, ...c } as never} />);
const step = (name: string) => screen.getByRole("heading", { name }).closest("li")!;

// Expected days: the filing day plus the posted months at 30.4375 days each, worked out with Python's datetime.
describe("a pending step on a case of one's own says when USCIS's posted time ends", () => {
  it.each([
    ["a K-1's petition", { caseBasis: "k1", k1FilingDate: "2026-06-01" }, "I-129F decision, likely", "April 1, 2027", "I-129F decision"],
    ["an I-485 based on asylum, by asylum's own time", { caseBasis: "asylum", i589FilingDate: "2023-01-05", i589ApprovalDate: "2025-01-06", i485FilingDate: "2026-02-01" }, "I-485 decision, likely", "February 1, 2029", "I-485"],
    ["an O-1's petition", { caseBasis: "o1", o1FilingDate: "2026-11-01" }, "I-129 decision, likely", "March 3, 2027", "I-129 decision"],
    ["an I-751", { caseBasis: "i751", i751FilingDate: "2026-06-01" }, "I-751 decision, likely", "March 1, 2028", "Biometrics"],
    ["an H-4 status", { caseBasis: "h4", h4StatusOnly: true, i539FilingDate: "2026-10-01" }, "I-539 decision, likely", "March 2, 2027", "I-539 decision"],
  ])("%s", async (_name, c, answer, day, heading) => {
    show(c);
    const said = `By USCIS's posted time (as of December 15, 2026), 8 in 10 are decided by ${day}.`;
    // First on the page, named by the form it decides, and never said again in the step's own box.
    const card = await screen.findByRole("region", { name: answer });
    expect(card).toHaveTextContent(said);
    expect(card.compareDocumentPosition(step(heading)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(step(heading)).not.toHaveTextContent(said);
  });
});

it("an H-4 case with no work permit is called H-4 status, and one with a work permit keeps its name", () => {
  const kind = () => screen.getByRole("button", { name: /change Kind of case/i }).textContent;
  const { unmount } = show({ caseBasis: "h4", h4StatusOnly: true, i539FilingDate: "2026-10-01" });
  expect(kind()).toContain("H-4 status");
  unmount();
  show({ caseBasis: "h4", h4FilingDate: "2026-10-01" });
  expect(kind()).toContain("H-4 work permit");
});

it("a waiting I-130 offers its interview day once the switch is on, and not before", () => {
  const c = { caseBasis: "family", familyCategory: "F2A", i130FilingDate: "2026-02-01" };
  const { unmount } = show(c);
  expect(within(step("I-130")).queryByText(/Interview, if USCIS set one/)).toBeNull();
  unmount();
  on.value = ["myRoad:stepDetailsOpen"];
  show(c);
  expect(within(step("I-130")).getByText(/Interview, if USCIS set one/)).toBeInTheDocument();
});

it("an H-1B case with its last day at the job says when the 60 days end", () => {
  render(<WorkVisaOverview caseId="c1" kind="h1b" today="2026-12-25" caseData={{ h1bStartDate: "2024-10-01", h1bEndDate: "2027-09-30", h1bJobEndedDate: "2026-12-18" }} />);
  const ahead = screen.getByRole("region", { name: "What's ahead on this H-1B case" });
  // 60 days from December 18, 2026.
  expect(ahead.textContent).toContain("Feb 16 2027");
});
