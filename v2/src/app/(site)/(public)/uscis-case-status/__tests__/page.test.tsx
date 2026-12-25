/**
 * /uscis-case-status?receipt=: the typed receipt's result ends with the lookup's box, where its email alert always sat
 * (#watch): the receipt's alert beside "Save it to my road", the receipt carried with the form our sample read when
 * it's one of the road's. A receipt for a form the road doesn't have gets the alert alone.
 */
import { render, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

const seen = vi.hoisted(() => ({ form: "I-485" as string | null, sampled: true }));
vi.mock("@/lib/db/uscisSample", () => ({
  getReceiptLastStatus: vi.fn(async () =>
    seen.sampled
      ? { form: seen.form, grp: "waiting", status: "Case Was Received", checked_on: "2026-12-08", since_on: "2026-11-02", month: "2026-11" }
      : null,
  ),
  getReceiptVisits: vi.fn(async () => null),
  getSampleSteps: vi.fn(async () => null),
  getSampleNext: vi.fn(async () => null),
}));
vi.mock("@/lib/uscis/torchClient", () => ({ uscisPublic: () => false }));
const sandbox = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/uscis/sandboxSession", () => ({ inSandboxSession: async () => sandbox.on }));
vi.mock("@/components/tools/UscisStatusResult", () => ({ UscisStatusResult: ({ receipt }: { receipt: string }) => <p>the live answer for {receipt}</p> }));
vi.mock("@/components/tools/UscisWatchForm", () => ({
  UscisWatchForm: ({ receipt, source }: { receipt?: string; source: string }) => (
    <p>
      the receipt alert for {receipt} from {source}
    </p>
  ),
}));
vi.mock("@/components/tools/UscisReceiptForm", () => ({ UscisReceiptForm: () => null }));
vi.mock("@/components/tools/SavedReceipts", () => ({ SavedReceipts: () => null }));
vi.mock("@/components/uscis/TypedReceiptBeacon", () => ({ TypedReceiptBeacon: () => null }));
vi.mock("@/components/uscis/FiledBeforeYours", () => ({ FiledBeforeYours: () => null }));
vi.mock("@/components/uscis/OddsLikeYours", () => ({ OddsLikeYours: () => null }));
vi.mock("@/components/uscis/OwnPostedTime", () => ({ OwnPostedTimeCard: () => null }));
vi.mock("@/components/uscis/ReceiptSampleNote", () => ({ ReceiptSampleNote: () => null }));
vi.mock("@/components/uscis/QueuedBlockLine", () => ({ QueuedBlockLine: () => null }));
vi.mock("@/components/uscis/ReceiptQueuedRefresh", () => ({ ReceiptQueuedRefresh: () => null }));
vi.mock("@/components/data/PageBasics", () => ({ PageBasics: () => null }));
vi.mock("@/components/tools/ToolPageFooter", () => ({ ToolPageFooter: () => null }));
vi.mock("@/components/tools/TimelinePictureLink", () => ({ TimelinePictureLink: () => null }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));

const { default: Page } = await import("../page");
const visit = async (receipt: string) => render(await Page({ searchParams: Promise.resolve({ receipt }) }));

beforeEach(() => {
  seen.form = "I-485";
  seen.sampled = true;
  sandbox.on = false;
});

describe("the admin's browser on USCIS's test system", () => {
  it("shows the live answer, says which system it is, and offers no alert, road or saved copy", async () => {
    sandbox.on = true;
    const { container } = await visit("ioe0000000011");
    expect(container).toHaveTextContent("the live answer for IOE0000000011");
    expect(container).toHaveTextContent("This browser is on USCIS's test system.");
    expect(container.querySelector("[data-lookup-follow]")).toBeNull();
    expect(container).not.toHaveTextContent("the receipt alert for");
  });

  it("never shows for anyone else", async () => {
    const { container } = await visit("ioe0000000011");
    expect(container).not.toHaveTextContent("test system");
    expect(container).not.toHaveTextContent("the live answer for");
  });
});

describe("a typed receipt's result", () => {
  it("ends with one box, at #watch: the receipt's alert beside Save it to my road, its form carried", async () => {
    const { container } = await visit("ioe0000000011");
    const boxes = container.querySelectorAll<HTMLElement>("[data-lookup-follow]");
    expect(boxes).toHaveLength(1);
    const box = boxes[0]!;
    expect(box.id).toBe("watch");
    expect(within(box).getByRole("heading", { name: "Keep up with this receipt" })).toBeInTheDocument();
    expect(box.querySelector("[data-choice=email]")?.textContent).toBe("the receipt alert for IOE0000000011 from uscis-case-status");
    expect(within(box).getByRole("link", { name: "Save it to my road" })).toHaveAttribute(
      "href",
      "/signup?side=waiting&road=IOE0000000011_I-485",
    );
    // The receipt card's own link to the alert still lands on it.
    expect(container.querySelectorAll("#watch")).toHaveLength(1);
  });

  it("carries the receipt alone when the sample hasn't read its form, so the road's box asks", async () => {
    seen.sampled = false;
    const { container } = await visit("IOE0000000011");
    const box = container.querySelector<HTMLElement>("[data-lookup-follow]")!;
    expect(within(box).getByRole("link", { name: "Save it to my road" })).toHaveAttribute(
      "href",
      "/signup?side=waiting&road=IOE0000000011",
    );
  });

  it("offers an H-1B petition's receipt the alert alone: it isn't a step of a green card road", async () => {
    seen.form = "I-129";
    const { container } = await visit("WAC3512345678");
    const box = container.querySelector<HTMLElement>("[data-lookup-follow]")!;
    expect(box.querySelector("[data-choice=email]")).not.toBeNull();
    expect(box.querySelector("[data-choice=road]")).toBeNull();
  });

  it("draws no box for a number that isn't a receipt", async () => {
    const { container } = await visit("not a receipt");
    expect(container.querySelector("[data-lookup-follow]")).toBeNull();
  });
});
