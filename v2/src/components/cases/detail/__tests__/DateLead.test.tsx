// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("convex/react", () => ({ useQuery: () => undefined, useMutation: () => vi.fn() }));

import { likelyLabel, windowPicture, windowWords } from "@/lib/greenCard/window";
import { CaseEstimateSection, DateLead } from "../CaseEstimateSection";

const said = (today: string) =>
  render(<DateLead date="2026-05-01" earliest="2026-04-20" latest="2026-06-15" expected={{ opens: "2026-04-20", to: "2026-06-15" }} caption="where recent decisions landed" today={today} />).container.textContent!.replace(/\s+/g, " ").trim();

it("the DOL card's lead never names a day behind the reader as one ahead", () => {
  expect(said("2026-03-01")).toBe("Around May 1, 2026 Apr 20 to Jun 15, 2026 where recent decisions landed");
  expect(said("2026-04-10")).toBe("Around May 1, 2026 Expected soon First likely day in 10 days Apr 20 to Jun 15, 2026 where recent decisions landed");
  expect(said("2026-04-25")).toBe("Around May 1, 2026 Could come any day now By Jun 15, 2026 where recent decisions landed");
  expect(said("2026-05-20")).toBe("Likely by Jun 15, 2026 Could come any day now");
  expect(said("2026-06-16")).toBe("Was likely by Jun 15, 2026 Later than expected 1 day past the last likely day");
});

it("says the estimate couldn't be loaded, only for a case waiting on DOL", () => {
  const text = (fields: object) =>
    render(<CaseEstimateSection caseData={{ _id: "c1" as never, ...fields }} />).container.textContent!;
  expect(text({ eta9089FilingDate: "2026-01-15" })).toContain("The estimate couldn’t be loaded just now. Reload the page to try again.");
  expect(text({ eta9089FilingDate: "2026-01-15", eta9089CertificationDate: "2026-09-01" })).not.toContain("couldn’t be loaded");
  expect(text({})).toBe("");
});

it("the bar against today says a passed likeliest day in the past", () => {
  expect(likelyLabel("2026-05-01", "2026-05-01")).toBe("Likely May 1, 2026");
  expect(likelyLabel("2026-05-01", "2026-05-02")).toBe("Was likeliest May 1, 2026");
  const w = { step: "perm" as const, started: null, from: "2026-04-01", to: "2026-06-15", likely: "2026-05-01" };
  expect(windowWords(w, windowPicture(w, "2026-06-16")!, "2026-06-16")).toMatch(/^Was likely between/);
});
