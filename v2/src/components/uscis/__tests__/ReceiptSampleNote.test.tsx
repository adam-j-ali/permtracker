// @vitest-environment jsdom
/**
 * A typed receipt's note from the sample: its own last status, dated by when the sample first saw it (the sample's
 * first sighting can be later than USCIS's change); the checked numbers around it, counted and the nearest listed;
 * and the links to its block and to every number checked in the block, at the page that holds this one.
 */
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const around = vi.hoisted(() => ({ rows: [] as Array<Record<string, string | null>> }));
const ahead = vi.hoisted(() => ({ checked: 0, open: 0 }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/uscisSample", () => ({
  getReceiptLastStatus: async () => ({
    form: "I-485",
    grp: "approved",
    status: "Case Was Approved",
    checked_on: "2026-11-24",
    since_on: "2026-11-20",
  }),
  getCasesAround: async () => around.rows,
  getMovesAround: async () => [{ receipt: "IOE0000000040", grp: "waiting" }],
  blockPlace: async (_r: string, form?: string | null) => ({ place: 60, checked: form ? ahead.checked : 0, open: form ? ahead.open : 0 }),
}));
vi.mock("@/lib/uscisSample", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/uscisSample")>()),
  RECEIPT_LAST_STATUS_SHOWN: true,
}));

const { ReceiptSampleNote } = await import("../ReceiptSampleNote");

const row = (n: number, grp: string) => ({
  receipt: `IOE00000000${String(n).padStart(2, "0")}`,
  form: "I-485",
  grp,
  status: grp === "approved" ? "Case Was Approved" : "Case Is Being Actively Reviewed By USCIS",
  checked_on: "2026-11-24",
  since_on: "2026-11-20",
});

describe("a typed receipt's note from the sample", () => {
  it("leaves the number's own status to the card above it, and says nothing of numbers around it when there are none", async () => {
    around.rows = [];
    const { container } = render(await ReceiptSampleNote({ receipt: "IOE0000000012" }));
    const text = container.textContent ?? "";
    expect(text).not.toContain("USCIS showed");
    expect(text).not.toContain("our sample checked");
    expect(text).toContain("See how cases in block IOE00000 are moving");
  });

  it("counts the numbers around it, lists the nearest ten each side, and links the block's list at this number's page", async () => {
    around.rows = [
      ...Array.from({ length: 15 }, (_, i) => row(10 + i, i % 3 ? "waiting" : "approved")),
      ...Array.from({ length: 15 }, (_, i) => row(40 + i, "waiting")),
      // Enough checked for the drawing: under fifty it is a sentence.
      ...Array.from({ length: 20 }, (_, i) => row(60 + i, "waiting")),
    ];
    const { container } = render(await ReceiptSampleNote({ receipt: "IOE0000000030" }));
    const text = container.textContent ?? "";
    expect(text).toContain("Of the 500 numbers around this one, 250 on each side, our sample checked 50: 5 approved, 45 waiting.");
    expect(text).toContain("From Nov 18 to Nov 24 we saw 1 of them change: 1 to another step.");
    // A phone shows the nearest three each side as cards, a short list; the table keeps the twenty.
    expect(container.querySelectorAll("ul li")).toHaveLength(6);
    const listed = [...container.querySelectorAll("tbody th")].map((th) => th.textContent?.trim());
    expect(listed).toHaveLength(20);
    expect(listed[0]).toBe("IOE0000000015");
    expect(listed[19]).toBe("IOE0000000049");
    const link = container.querySelector('a[href^="/uscis-receipt-blocks/IOE00000/numbers"]');
    // The number goes to the list in the page's memory, never in the address.
    expect(link?.getAttribute("href")).toBe("/uscis-receipt-blocks/IOE00000/numbers?page=3");
    for (const a of container.querySelectorAll("a")) expect(a.getAttribute("href")).not.toContain("IOE0000000030");
  });

  it("keeps the counts and drops the squares when under fifty of the 500 were checked", async () => {
    around.rows = Array.from({ length: 30 }, (_, i) => row(40 + i, i % 3 ? "waiting" : "approved"));
    const { container } = render(await ReceiptSampleNote({ receipt: "IOE0000000030" }));
    expect(container.textContent).toContain("our sample checked 30: 10 approved, 20 waiting.");
    expect(container.textContent).not.toContain("A colored square is a number");
  });

  it("says how many lower numbers of the same form in the block are still open, of those the sample checked", async () => {
    around.rows = [];
    ahead.checked = 8643;
    ahead.open = 6348;
    const { container } = render(await ReceiptSampleNote({ receipt: "IOE0000000030", form: "I-485" }));
    const text = container.textContent ?? "";
    // A floor: only the numbers the sample checked are counted, so the line says "at least".
    expect(text).toContain("At least 6,348 still open ahead of yours");
    expect(text).toContain("Of the 8,643 lower I-485 numbers in block IOE00000 our sample checked, 6,348 are still waiting or answering an evidence request, and 2,295 are decided. Numbers we didn't check can be open too, and USCIS doesn't always decide in receipt order, so read it as a guide.");
  });

  it("leaves the count out with no form, or when the sample checked none below it", async () => {
    around.rows = [];
    ahead.checked = 0;
    ahead.open = 0;
    const none = render(await ReceiptSampleNote({ receipt: "IOE0000000030", form: "I-485" }));
    expect(none.container.textContent).not.toContain("ahead of yours");
    ahead.checked = 50;
    ahead.open = 10;
    const noForm = render(await ReceiptSampleNote({ receipt: "IOE0000000030" }));
    expect(noForm.container.textContent).not.toContain("ahead of yours");
  });
});
