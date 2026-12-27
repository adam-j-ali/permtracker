// @vitest-environment jsdom
/** A form's approvals page carries the note while USCIS has stopped on that form, above the month's count. */
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
const getFormPace = vi.hoisted(() => vi.fn(async () => null as unknown));
vi.mock("@/lib/db/uscisDecisions", () => ({
  getFormPace, getDailyMoves: async () => null, getMonthSoFar: async () => null, getTwoWeeks: async () => null, getFormDecisions: async () => null, getWeeklyWaits: async () => null,
  getDecisionForms: async () => [],
  getDecisionLetters: async () => ({ from: "2026-12-01", to: "2026-12-19", forms: { "I-485": [["IOE", 21_456, 2_643], ["MSC", 60, 19]] } }),
}));
vi.mock("@/lib/db/uscisMonthly", () => ({ getUscisMonthly: async () => null }));
vi.mock("@/lib/db/uscisSample", () => ({ getSampleMonths: async () => null, getSampleRfe: async () => null }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/lib/convexStatic", () => ({ queryStatic: async () => false }));

import { tooFewWords } from "@/lib/floors";

const { default: FormApprovalsPage } = await import("../page");
const text = async (form: string) => render(await FormApprovalsPage({ params: Promise.resolve({ form }) })).container.textContent;

it("counts the decisions by the letters on the receipt, and says IOE names no office", async () => {
  const said = (await text("i-485"))!.replace(/\u2011/g, "-");
  expect(said).toContain("From December 1, 2026 to December 19, 2026, we saw USCIS decide 24,178 I-485s. The letters show where the receipt number came from, and they don't tell you which office has the case now.");
  expect(said).toContain(`60 approved, 19 denied. ${tooFewWords("share", 79, "decisions")}`);
  expect(said).toContain("IOE is USCIS's electronic system and names no office.");
  expect(await text("i-130")).not.toContain("letters on the receipt");
});

it("says when USCIS has almost stopped approving the form, on that form alone", async () => {
  getFormPace.mockResolvedValue({
    as_of: new Date().toISOString().slice(0, 10), judged_to: "2026-12-18",
    forms: { "I-130": { kind: "stopped", since: "2026-12-15", through: "2026-12-18", days: 4, approved: 12, usual: 3_812, again: null } },
  });
  expect(await text("i-130")).toContain("I-130 approvals have almost stopped since December 15, 2026");
  expect(await text("i-485")).not.toContain("almost stopped");
});
