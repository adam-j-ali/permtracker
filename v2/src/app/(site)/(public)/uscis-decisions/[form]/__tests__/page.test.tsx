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
}));
vi.mock("@/lib/db/uscisMonthly", () => ({ getUscisMonthly: async () => null }));
vi.mock("@/lib/db/uscisSample", () => ({ getSampleMonths: async () => null, getSampleRfe: async () => null }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/lib/convexStatic", () => ({ queryStatic: async () => false }));

const { default: FormApprovalsPage } = await import("../page");
const text = async (form: string) => render(await FormApprovalsPage({ params: Promise.resolve({ form }) })).container.textContent;

it("says when USCIS has almost stopped approving the form, on that form alone", async () => {
  getFormPace.mockResolvedValue({
    as_of: new Date().toISOString().slice(0, 10), judged_to: "2026-12-18",
    forms: { "I-130": { kind: "stopped", since: "2026-12-15", through: "2026-12-18", days: 4, approved: 12, usual: 3_812, again: null } },
  });
  expect(await text("i-130")).toContain("I-130 approvals have almost stopped since December 15, 2026");
  expect(await text("i-485")).not.toContain("almost stopped");
});
