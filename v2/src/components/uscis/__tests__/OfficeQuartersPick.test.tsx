import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("time=6"),
  useRouter: () => ({}),
  usePathname: () => "/",
}));

import { OfficeQuartersPick } from "../OfficeQuartersPick";

/** Quarters added up: a count USCIS withholds is never added as zero. */
describe("adding up quarters of I-485s", () => {
  const out = renderToStaticMarkup(
    <OfficeQuartersPick
      quarters={[
        ["2026-03", 100, 80, 5],
        ["2026-06", 110, 90, 6],
        ["2026-09", 120, 95, 7],
      ]}
      offices={[
        ["Alpha", null, [0, 1, 1, 0, 0, 10, 2, 0, 0, 20, 3, 0]],
        ["Beta", null, [0, 1, 1, 0, 0, 500, null, 0, 0, 500, 4, 0]],
      ]}
    />,
  ).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");

  it("sums the quarters ending in the months picked, and names the months they cover", () => {
    expect(out).toContain("In the 2 quarters from April 2026 to September 2026, USCIS received 230 employment-based I-485s, approved 185 and denied 13.");
    expect(out).toContain("30 approved, 5 denied");
  });

  it("leaves out an office with a withheld count, and says so", () => {
    expect(out).not.toContain("Beta");
    expect(out).toContain("1 office is left out");
  });
});
