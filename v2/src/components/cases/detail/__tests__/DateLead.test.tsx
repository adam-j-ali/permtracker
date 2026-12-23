// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("convex/react", () => ({ useQuery: () => undefined, useMutation: () => vi.fn() }));

import { likelyLabel, windowPicture, windowWords } from "@/lib/greenCard/window";
import { DateLead } from "../CaseEstimateSection";

const said = (today: string) =>
  render(<DateLead date="2026-05-01" earliest="2026-04-01" latest="2026-06-15" caption="where recent decisions landed" today={today} />).container.textContent!.replace(/\s+/g, " ").trim();

it("the DOL card's lead never names a day behind the reader as one ahead", () => {
  expect(said("2026-03-01")).toBe("Around May 1, 2026 Apr 1 to Jun 15, 2026 where recent decisions landed");
  expect(said("2026-04-10")).toBe("Around May 1, 2026 By Jun 15, 2026 where recent decisions landed");
  expect(said("2026-05-20")).toBe("Any day now By Jun 15, 2026 where recent decisions landed");
  expect(said("2026-06-16")).toBe("Was likely by Jun 15, 2026 That day has passed.");
});

it("the bar against today says a passed likeliest day in the past", () => {
  expect(likelyLabel("2026-05-01", "2026-05-01")).toBe("Likely May 1, 2026");
  expect(likelyLabel("2026-05-01", "2026-05-02")).toBe("Was likeliest May 1, 2026");
  const w = { started: null, from: "2026-04-01", to: "2026-06-15", likely: "2026-05-01" };
  expect(windowWords(w, windowPicture(w, "2026-06-16")!, "2026-06-16")).toMatch(/^Was likely between/);
});
