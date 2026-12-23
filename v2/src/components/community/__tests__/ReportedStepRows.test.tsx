import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

const rows = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/client", () => ({ rows }));

import { getNewestReportedSteps, NEWEST_STEPS, stepsOfForm } from "@/lib/db/communityReports";

import { ReportedStepRows } from "../ReportedStepRows";

/** The newest reported steps under a page's medians: read from the table that holds listed cases alone, family cases kept apart. */
describe("the newest reported steps", () => {
  it("reads the form's own steps, family cases left out unless asked for, and prints each row with its dates", async () => {
    rows.mockResolvedValueOnce([
      { row_id: "a:i140", step: "i140", days: "12", started: "2026-12-01", finished: "2026-12-13", premium: "premium", category_code: "eb2-niw", office_name: null, post_name: null },
      { row_id: "b:i140", step: "i140", days: 200, started: "2026-05-01", finished: "2026-11-17", premium: null, category_code: "unsaid", office_name: "San Jose, California", post_name: null },
    ]);
    const got = await getNewestReportedSteps(stepsOfForm("I-140"), { category: "eb2-niw" });
    const [sql, args] = rows.mock.calls[0] as [string, string[]];
    expect(sql).toContain("FROM reported_steps");
    expect(sql).toContain("kind <> 'family'");
    expect(sql).toContain(`LIMIT ${NEWEST_STEPS}`);
    expect(sql.match(/\?/g)).toHaveLength(args.length);
    const { container } = render(<ReportedStepRows rows={got} name="I-140" all={{ form: "I-140" }} />);
    const text = container.textContent!;
    expect(text).toContain("I-140 filed to approved");
    expect(text).toContain("EB-2 NIW, premium");
    expect(text).toContain("San Jose, California");
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/case-search?programs=reported-steps&reported-steps.form=I-140");
  });

  it("is absent with no rows, and a table not built yet reads as none", async () => {
    rows.mockRejectedValueOnce(new Error("no such table: reported_steps"));
    expect(await getNewestReportedSteps(["i140"])).toEqual([]);
    expect(render(<ReportedStepRows rows={[]} name="I-140" />).container.textContent).toBe("");
  });
});
