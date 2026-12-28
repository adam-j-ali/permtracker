import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getWeeklyWaits = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/uscisDecisions", () => ({ getWeeklyWaits }));
vi.mock("@/lib/db/uscisPosted", () => ({ getUscisPosted: async () => null }));
vi.mock("@/lib/db/uscisQuarterly", () => ({ getUscisFormQuarter: async () => null }));
vi.mock("@/lib/db/uscisFigures", () => ({ getDacaActive: async () => null, getDacaRequests: async () => null }));
vi.mock("@/components/uscis/DacaFigures", () => ({ DacaHolders: () => null, DacaRequestsByYear: () => null }));
vi.mock("@/lib/readerToday", () => ({ readerToday: () => "2026-12-24" }));

import DacaPage from "../page";

const within = [0, 300, 350, 400, 400, 400, 400, 420, 440, 460];
const DOC = {
  as_of: "2026-12-24", min_week: 100, soon_days: 21,
  forms: { "I-821D": { from: "2026-07-06", newest: "2026-12-14", dated_within: 1, quarters: [], weeks: [["2026-12-14", 3_840, 170, 167, 174, 0.002]] } },
  records: {
    "I-821D": {
      to: "2026-12-21", step: 15,
      filed: ["2026-07-06", "2026-07-13", "2026-07-20", "2026-07-27", "2026-08-10"].map((w) => [w, 1_000, 500, 10, 29, w < "2026-08" ? within : [0]]),
      filed_months: [["2026-08-01", 1_050, 105, 0, 29, [0, 105]]],
      months: { "2026-12-14": [1_000, [["2026-04", 300, 256], ["2026-11", 400, 28]]] },
    },
  },
};

const shown = async () => render(await DacaPage());
beforeEach(() => getWeeklyWaits.mockReset());

import { FLOORS } from "@/lib/floors";

describe("/daca, what recent approvals say", () => {
  it("shows the filing months, the week the reader filed, the days left, and no date", async () => {
    getWeeklyWaits.mockResolvedValue(DOC);
    const { container } = await shown();
    expect(container.querySelector("#approvals")?.textContent).toContain("November 2026 (40%, after a median of 28 days) and April 2026 (30%, after a median of 256 days)");
    // Two figures side by side, each with its base and the weeks counted.
    expect(container.querySelector("#not-filed")?.textContent).toContain("46%");
    expect(container.querySelector("#not-filed")?.textContent).toContain("approved within 150 days");
    expect(container.querySelector("#not-filed")?.textContent).toMatch(/[0-9,]+ of [0-9,]+ requests we checked, received /);
    // The first card's last date and the second card's share are two words.
    expect(container.querySelector("#not-filed")?.textContent).toMatch(/ \d{4} \d+% ?approved within/);
    expect(container.querySelector("#approval-waits")?.textContent).toContain("had waited a median of 170 days, give or take 4");
    expect(container.querySelector("#filed")?.textContent).toContain("We don't predict your approval date.");

    fireEvent.change(screen.getByLabelText("The day USCIS received your request"), { target: { value: "2026-07-22" } });
    expect(container.querySelector("#filed")?.textContent).toContain("500 (50%) were approved and 490 (49%) were still waiting.");

    expect(container.querySelector("#approvals")?.textContent).toContain("counts among those still waiting. USCIS's DACA page, read December 24, 2026");

    // A week with too few offers its month.
    fireEvent.change(screen.getByLabelText("The day USCIS received your request"), { target: { value: "2026-08-05" } });
    expect(container.querySelector("#filed")?.textContent).toContain(`fewer than ${FLOORS.share.min} requests USCIS received that week, too few to say.`);
    fireEvent.click(screen.getByRole("button", { name: "Show everyone who filed in August 2026" }));
    expect(container.querySelector("#filed")?.textContent).toContain("We checked 1,050 requests USCIS received in August 2026.");

    fireEvent.change(screen.getByLabelText("The day your DACA ends"), { target: { value: "2027-05-08" } });
    expect(container.textContent).toContain("From today, you have 135 days. Of the 4,000 requests we checked");
    expect(window.location.search).toBe("");
  });

  it("leaves the parts out while the form isn't shown, or before the first load", async () => {
    getWeeklyWaits.mockResolvedValue({ ...DOC, forms: {}, records: {} });
    expect((await shown()).container.querySelector("#approvals, #filed, #not-filed, #approval-waits")).toBeNull();
    getWeeklyWaits.mockResolvedValue(null);
    expect((await shown()).container.querySelector("#approvals")).toBeNull();
  });
});
