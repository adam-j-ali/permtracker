import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ analytics: { capture } }));

import { RECEIPT_MONTH_SHARE_EVENT, ReceiptMonthShare, type ReceiptMonthShareProps } from "../ReceiptMonthShare";

const SHARE: ReceiptMonthShareProps = {
  form: "I-765",
  slug: "i-765",
  month: "2026-04",
  label: "April 2026",
  text: [
    "I-765 cases filed online in April 2026",
    "Approved: 46%, 39,824 cases",
    "Still open: 43%, 36,711 cases",
    "All 85,754 cases checked on USCIS's Case Status page, as of November 30, 2026.",
    "https://permtracker.app/uscis-processing-times/i-765/2026-04",
  ].join("\n"),
  url: "https://permtracker.app/uscis-processing-times/i-765/2026-04",
  path: "/uscis-processing-times/i-765/2026-04",
  alt: "I-765 cases filed online in April 2026: 46% approved (39,824), 43% still open (36,711).",
};

describe("ReceiptMonthShare", () => {
  const writeText = vi.fn();
  const write = vi.fn();
  const realClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  const realShare = Object.getOwnPropertyDescriptor(navigator, "share");

  beforeEach(() => {
    capture.mockReset();
    writeText.mockReset().mockResolvedValue(undefined);
    write.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText, write } });
  });
  afterEach(() => {
    if (realClipboard) Object.defineProperty(navigator, "clipboard", realClipboard);
    if (realShare) Object.defineProperty(navigator, "share", realShare);
    else delete (navigator as { share?: unknown }).share;
    vi.unstubAllGlobals();
  });

  const open = async () => {
    render(<ReceiptMonthShare share={SHARE} />);
    const button = screen.getByRole("button", { name: "Share April 2026" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    return screen.getByRole("region", { name: "Share April 2026" });
  };

  it("opens the month's dated picture, with every figure in its alt text, and a way to save it", async () => {
    await open();
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toBe("/uscis-processing-times/i-765/2026-04/share.png");
    expect(img.getAttribute("alt")).toBe(SHARE.alt);
    const save = screen.getByRole("link", { name: /save picture/i });
    expect(save.getAttribute("href")).toBe("/uscis-processing-times/i-765/2026-04/share.png");
    expect(save.getAttribute("download")).toBe("i-765-2026-04.png");
  });

  it("copies the link with the month in it, says so, and records the share", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: /copy link/i }));
    expect(writeText).toHaveBeenCalledWith("https://permtracker.app/uscis-processing-times/i-765/2026-04");
    expect(screen.getByRole("status").textContent).toBe("Link to April 2026 copied.");
    expect(capture).toHaveBeenCalledWith(RECEIPT_MONTH_SHARE_EVENT, { action: "link", form: "I-765", month: "2026-04" });
    expect(RECEIPT_MONTH_SHARE_EVENT).toBe("uscis_month_share");
  });

  it("copies the text with the figures and the link, and shows that text on the page", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: /copy text/i }));
    expect(writeText).toHaveBeenCalledWith(SHARE.text);
    expect(screen.getByText(/Approved: 46%, 39,824 cases/)).toBeTruthy();
    expect(capture).toHaveBeenCalledWith(RECEIPT_MONTH_SHARE_EVENT, { action: "text", form: "I-765", month: "2026-04" });
  });

  it("copies the picture itself where the browser can", async () => {
    vi.stubGlobal("ClipboardItem", class { constructor(public items: Record<string, unknown>) {} });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new Blob(["png"]), { status: 200 })));
    await open();
    await userEvent.click(screen.getByRole("button", { name: /copy picture/i }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Picture copied. Paste it into a chat or a post."));
    expect(write).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(RECEIPT_MONTH_SHARE_EVENT, { action: "image", form: "I-765", month: "2026-04" });
  });

  it("says plainly when a browser can't copy, and records no share", async () => {
    vi.stubGlobal("ClipboardItem", undefined);
    writeText.mockRejectedValue(new Error("denied"));
    await open();
    await userEvent.click(screen.getByRole("button", { name: /copy picture/i }));
    expect(screen.getByRole("status").textContent).toBe("This browser can't copy pictures. Save it instead.");
    await userEvent.click(screen.getByRole("button", { name: /copy link/i }));
    expect(screen.getByRole("status").textContent).toBe("This browser didn't allow copying. Select the text below instead.");
    expect(capture).not.toHaveBeenCalled();
  });

  it("hands the text to the phone's share sheet where there is one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    await open();
    await userEvent.click(screen.getByRole("button", { name: /share to a chat/i }));
    expect(share).toHaveBeenCalledWith({ text: SHARE.text });
    expect(capture).toHaveBeenCalledWith(RECEIPT_MONTH_SHARE_EVENT, { action: "sheet", form: "I-765", month: "2026-04" });
  });

  it("offers no share sheet where the browser has none", async () => {
    delete (navigator as { share?: unknown }).share;
    await open();
    expect(screen.queryByRole("button", { name: /share to a chat/i })).toBeNull();
  });
});
