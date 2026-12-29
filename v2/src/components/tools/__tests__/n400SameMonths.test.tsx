import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { N400LineTool } from "@/components/uscis/N400LineTool";
import { countsFor, packCountry, type N400Counts } from "@/lib/n400Offices";
import { shiftMonth } from "@convex/lib/months";
import { UscisCaseTimeline, type InquiryRow } from "../UscisCaseTimeline";

/**
 * The same office and filing day read the same months on the case tool and on the office's N-400 page: both work them
 * out from the same saved counts.
 */

/** A country of 1,000 filed and decided a month, the last ten undecided, and an office that has slowed lately. */
const counts: N400Counts = {
  country: packCountry(Array.from({ length: 26 }, (_, i) => ({ month: shiftMonth("2024-10", i), received: 1_000, decided: 1_000, done: i < 16 ? 1 : 0 }))),
  ends: ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"],
  offices: { SNJ: [[300, 300, 1_000], [300, 300, 1_000], [300, 250, 1_050], [300, 150, 1_200]] },
};

const asked = vi.hoisted(() => vi.fn<() => Promise<Response>>());
vi.mock("@/lib/net/dataFetch", () => ({ dataFetch: asked }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/tools/uscis-case-inquiry",
}));

beforeAll(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 29, 12), toFake: ["Date"] });
});
afterAll(() => {
  vi.useRealTimers();
});

const row: InquiryRow = { form: "N-400", subtype: "160A", label: "Application for Naturalization", office: "SNJ", officeLabel: "San Jose CA", requestDate: null, posted: null, postedText: null, median: null };
const DAY = "2026-07-16";
const MONTHS = /(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}/g;

/** The month half are decided by, then the range's two ends, as a page's text says them. */
const read = (text: string) => ({
  half: /(?:half of the people still waiting from your day are decided by|Half are decided by about) (\w+ \d{4})/.exec(text)?.[1],
  range: /(?:Between|between) (\w+ \d{4}) and (\w+ \d{4})/.exec(text)?.[0].match(MONTHS),
});

describe("an N-400's months", () => {
  it("are the same on the case tool as on the office's page", async () => {
    const page = render(<N400LineTool counts={countsFor(counts, "SNJ")} office="SNJ" follow={null} />);
    fireEvent.change(screen.getByLabelText(/The day you filed/), { target: { value: DAY } });
    const onPage = read(page.container.textContent!);
    page.unmount();

    asked.mockResolvedValue(Response.json({ ok: true, n400Line: { office: "SNJ", name: "San Jose", counts: countsFor(counts, "SNJ") } }));
    const tool = render(<UscisCaseTimeline rows={[row]} published="2026-12-15" formNames={{}} />);
    fireEvent.change(screen.getByLabelText("Receipt date"), { target: { value: DAY } });
    await waitFor(() => expect(tool.container.textContent).toContain("half of the people still waiting from your day"));

    expect(onPage.half).toBeTruthy();
    expect(onPage.range).toHaveLength(2);
    expect(read(tool.container.textContent!)).toEqual(onPage);
  });
});
