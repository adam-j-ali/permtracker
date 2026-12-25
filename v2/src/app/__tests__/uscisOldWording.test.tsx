import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { formatInt } from "@/lib/format";
import { OLD_WORDINGS } from "@/lib/uscisStatusPages";
import { statusAnchor } from "@/lib/uscis/statusGroups";

const [old] = OLD_WORDINGS;
const next = [{ status: "Case Was Approved", n: 800, timed: 700, median: 20 }];
const doc = {
  as_of: "2026-12-24",
  from: "2026-11-23",
  days: 31,
  window: 90,
  floor: 30,
  entries: [
    { form: null, status: old!.standIn, moves: 1234, timed: 700, next },
    { form: "I-765", status: old!.standIn, moves: 1234, timed: 700, next },
  ],
};

vi.mock("@/lib/db/uscisSample", () => ({ getSampleNext: vi.fn(async () => doc) }));
vi.mock("@/components/tools/StageNextStep", () => ({ StageClosingBox: () => null }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("next/navigation", () => ({ notFound: vi.fn(), permanentRedirect: vi.fn(), usePathname: () => "/", useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }));

describe("an old wording's page", () => {
  it("names the current wording on every figure and never gives the counts as its own", async () => {
    const Page = (await import("@/app/(site)/(public)/uscis-case-statuses/[status]/page")).default;
    const { container } = render(await Page({ params: Promise.resolve({ status: statusAnchor(old!.title) }) }));
    expect(container.querySelector("h1")?.textContent).toBe(old!.title);
    const note = container.querySelector("[data-stand-in]");
    expect(note?.textContent).toContain("We saw no case leave this wording in the last 31 days.");
    expect(note?.querySelector("a")?.getAttribute("href")).toBe(`/uscis-case-statuses/${statusAnchor(old!.standIn)}`);
    // Nothing above the note counts anything, and every section that does is headed by the current wording.
    expect(container.querySelector("header")?.textContent).not.toContain(formatInt(1234));
    for (const id of ["next-title", "forms-title", "sat-title"]) expect(container.querySelector(`#${id}`)?.textContent).toContain(old!.standIn);
    expect(container.textContent).toContain(`For “${old!.standIn}”, every form together, from ${formatInt(1234)} cases.`);
  });
});
