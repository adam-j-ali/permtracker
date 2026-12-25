/** The day's page carries the decisions by receipt letters, for the form picked and for every form together. */
import { renderToReadableStream } from "react-dom/server.browser";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); }, useRouter: () => ({ push: vi.fn() }), usePathname: () => "/uscis-decisions", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/db/uscisDecisions", () => ({
  getDecisionDays: async () => ["2026-12-21"], getDayDecisions: async () => [], getDecisionSpans: async () => ({}), getWeekdays: async () => null,
  getTwoWeeks: async () => null, getFormDecisions: async () => null, getDecisionForms: async () => [], getDailyMoves: async () => null,
  getDecisionLetters: async () => ({ from: "2026-12-01", to: "2026-12-19", forms: { "": [["IOE", 900, 100], ["SRC", 90, 20]], "I-765": [["IOE", 700, 100], ["SRC", 90, 20]] } }),
}));
vi.mock("@/lib/db/uscisSample", () => ({ getSampleRfe: async () => null }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));

const { default: Page } = await import("../page");
const text = async (search: Record<string, string>) => {
  const stream = await renderToReadableStream(<Page searchParams={Promise.resolve(search)} />);
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/\u2011/g, "-");
};

it("counts them for the form picked, with the share", async () => {
  const said = await text({ form: "I-765" });
  expect(said).toContain("I-765 decisions by the letters on the receipt");
  expect(said).toContain("90 approved, 20 denied. 82% approved, give or take");
});

it("gives every form's counts with no share", async () => {
  const said = await text({});
  expect(said).toContain("Pick a form to see how many of each were approved.");
  expect(said).toContain("900 approved, 100 denied.");
  expect(said).not.toContain("90% approved");
});
