import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TelegramPanel, type TelegramData } from "../TelegramPanel";

const AT = Date.UTC(2026, 11, 6, 23, 0);

const data = (over: Partial<TelegramData> = {}): TelegramData => ({
  botReady: true,
  people: 6,
  daily: 3,
  chatsEver: 7,
  open: { case: 3, receipt: 5, block: 1, bulletin: 0, queue: 0, month: 0, employer: 0 },
  stoppedLast7d: 1,
  sentLast24h: 14,
  sendLimit: 2000,
  linksLast24h: 2,
  failedLast24h: 0,
  failedLast7d: 0,
  capped: false,
  follows: [
    { chat: "Chat 7", kind: "receipt", target: "a receipt in IOE091234", status: "Case Was Received", open: true, createdAt: AT, lastCheckedAt: AT, closedAt: null, failures: 0 },
    { chat: "Chat 1", kind: "case", target: "G-100-26000-000001", status: null, open: false, createdAt: AT - 9e8, lastCheckedAt: null, closedAt: AT - 3e8, failures: 5 },
  ],
  recentFailures: [],
  ...over,
});

describe("TelegramPanel", () => {
  it("says it's working, then the people, follows, messages and failures", () => {
    render(<TelegramPanel data={data()} />);
    expect(screen.getByRole("heading", { name: "Telegram bot" })).toBeTruthy();
    expect(screen.getByText("Working: nothing failed in the last 24 hours.")).toBeTruthy();
    expect(screen.getByText("People using it now").nextElementSibling?.textContent).toBe("6");
    expect(screen.getByText("3 cases, 5 receipts, 1 block, 0 bulletin lines, 0 queue months, 0 USCIS months, 0 employers")).toBeTruthy();
    expect(screen.getByText("of 2,000 a day; 2 new links made")).toBeTruthy();
  });

  it("lists each follow by chat number, with why a stopped one stopped", () => {
    render(<TelegramPanel data={data()} />);
    expect(screen.getByRole("region", { name: "Newest Telegram follows" })).toBeTruthy();
    expect(screen.getByText("a receipt in IOE091234")).toBeTruthy();
    expect(screen.getByText(/^Stopped .* after 5 failed sends$/)).toBeTruthy();
    // A stopped follow that never read anything says so; an open one says it hasn't been checked yet.
    expect(screen.getByText("Never checked")).toBeTruthy();
    expect(screen.queryByText("Not read yet")).toBeNull();
  });

  it("puts a missing token or a failure first, and says so plainly when nobody follows anything", () => {
    const { unmount } = render(<TelegramPanel data={data({ botReady: false })} />);
    expect(screen.getByText("The bot's token isn't set on this deployment: nothing is sent.")).toBeTruthy();
    unmount();
    render(
      <TelegramPanel
        data={data({ failedLast24h: 2, follows: [], recentFailures: [{ at: AT, operation: "telegramSend.sweep", message: "Telegram 400: chat not found" }] })}
      />,
    );
    expect(screen.getByText("2 failed in the last 24 hours. The newest are listed below.")).toBeTruthy();
    expect(screen.getByText("Nobody has followed anything on Telegram yet.")).toBeTruthy();
    expect(screen.getByText("Telegram 400: chat not found")).toBeTruthy();
  });
});
