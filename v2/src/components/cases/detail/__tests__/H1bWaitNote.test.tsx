/** An H-1B petition's reported pace on its case: the day is said as ahead while it is, and as passed after it; and the kind of petition, asked only where USCIS's time turns on it. */
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

import { H1bWaitNote } from "../H1bWaitNote";

const step = { median: 60, p25: 40, p75: 90, n: 45, bins: [] };
vi.mock("convex/react", () => ({ useMutation: () => vi.fn(), useQuery: () => undefined }));
vi.mock("@/hooks/useStepFigures", () => ({ useStepFigures: () => ({ figures: { h1b: { premium: step, regular: step }, petitionVisas: { h1b: { min: 6, max: 16, postedOn: "2026-12-15", where: "x" } }, petitions: { "I-129|137-H1B3": { min: 12, max: 12, postedOn: "2026-12-15", where: "x" } } } }) }));

const said = (today: string) => {
  const { container, unmount } = render(<H1bWaitNote caseData={{ h1bFilingDate: "2026-10-01" }} premiumKept today={today} />);
  const text = container.textContent ?? "";
  unmount();
  return text;
};

describe("the H-1B pace line", () => {
  it("names the day while it's ahead, through the day itself, and says it passed after", () => {
    expect(said("2026-11-29")).toContain("that is by Nov 30, 2026.");
    expect(said("2026-11-30")).not.toContain("passed");
    expect(said("2026-12-01")).toContain("that was by Nov 30, 2026. That day has passed.");
  });
});

describe("the kind of H-1B petition", () => {
  const c = { caseType: "h1b", h1bFilingDate: "2026-10-01" };
  const note = (more: object, props: object = {}) => {
    const r = render(<H1bWaitNote caseData={{ ...c, ...more }} premiumKept today="2026-11-01" kindOpen caseId="c1" {...props} />);
    const out = { text: r.container.textContent ?? "", asks: r.queryByRole("button", { name: /Pick the kind/ }) !== null };
    r.unmount();
    return out;
  };

  it("is asked while the petition waits on a posted time, and never once known, premium or closed", () => {
    expect(note({}).asks).toBe(true);
    expect(note({}, { kindOpen: false }).asks).toBe(false);
    expect(note({ premiumStartDate: "2026-10-01" }).asks).toBe(false);
    expect(note({ petitionKind: "h1b-extension" })).toMatchObject({ asks: false, text: expect.stringContaining("is 12 months") });
  });
});
