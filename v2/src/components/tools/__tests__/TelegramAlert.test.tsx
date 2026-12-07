import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Telegram choice under each alert's email form (components/tools/TelegramAlert.tsx): hidden while the switch is
 * off, under every form that has a browser notification once it's on, asking its own route for a one-time link, and
 * showing that link to open in a new tab, or why it couldn't.
 */

const flag = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/alertChannels", () => ({
  USCIS_PUSH_ON: false,
  QUEUE_CHANNELS_ON: true,
  EMPLOYER_CHANNELS_ON: true,
  MATCH_CHANNELS_ON: true,
  get TELEGRAM_ON() {
    return flag.on;
  },
  TELEGRAM_STOP_LINE: "stop line",
}));

const { TelegramAlert, CaseTelegramAlert, ReceiptTelegramAlert, BlockTelegramAlert, BulletinTelegramAlert, QueueTelegramAlert, EmployerTelegramAlert } =
  await import("../TelegramAlert");
const { QueueAlertForm } = await import("@/components/queue/QueueAlertForm");
const { EmployerFollowForm } = await import("@/components/employers/EmployerFollowForm");
const { UscisWatchForm } = await import("../UscisWatchForm");
const { BlockFollowForm } = await import("@/components/uscis/BlockFollowForm");
const { WatchThisNumber } = await import("../WatchThisNumber");

const R = "EAC3512345678";
const LINK = "https://t.me/PermTrackerTestBot?start=abcdefghijklmnopqrstuvwxyz012345";

beforeEach(() => {
  flag.on = true;
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the Telegram choice", () => {
  it("renders nothing while the switch is off", () => {
    flag.on = false;
    const { container } = render(
      <>
        <CaseTelegramAlert caseNumber="G-100-26100-111111" />
        <ReceiptTelegramAlert receipt={R} />
        <BlockTelegramAlert block="IOE09366" />
        <BulletinTelegramAlert category="EB2" country="india" />
      </>,
    );
    expect(container.textContent).toBe("");
  });

  it("says, for a PERM job's wage request, that it also brings the PERM case that may follow it", () => {
    const { container, unmount } = render(<CaseTelegramAlert caseNumber="P-100-26118-846661" />);
    expect(container.textContent).toContain("once DOL issues the wage, one for each PERM case that may follow it");
    unmount();
    const other = render(<CaseTelegramAlert caseNumber="G-100-26100-111111" />);
    expect(other.container.textContent).not.toContain("may follow it");
  });

  it("sits under the case, receipt and block forms", () => {
    render(<WatchThisNumber caseNumber="G-100-26100-111111" program="perm" />);
    render(<UscisWatchForm receipt={R} source="test" />);
    render(<BlockFollowForm block="IOE09366" source="test" />);
    expect(screen.getAllByText("Or a Telegram message")).toHaveLength(3);
  });

  it("asks its own route for a link and offers it to open in a new tab", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: true, message: "Open Telegram and tap Start.", url: LINK }));
    render(<ReceiptTelegramAlert receipt={R} />);
    fireEvent.click(screen.getByRole("button", { name: /Get it on Telegram/ }));
    const open = await screen.findByRole("link", { name: /Open Telegram and tap Start/ });
    expect(open.getAttribute("href")).toBe(LINK);
    expect(open.getAttribute("target")).toBe("_blank");
    expect(open.getAttribute("rel")).toContain("noopener");
    expect(fetchMock).toHaveBeenCalledWith("/c/uscis-alert/telegram", expect.objectContaining({ method: "POST", body: JSON.stringify({ receipt: R }) }));
    expect(screen.getByRole("status").textContent).toMatch(/works once, within an hour/);
  });

  it("sits under the queue and employer forms, beside the browser notification", () => {
    render(<QueueAlertForm source="test" newestMonth="2026-12" />);
    render(<EmployerFollowForm slug="adobe-inc" source="test" />);
    expect(screen.getAllByText("Or a Telegram message")).toHaveLength(2);
  });

  it("asks for the queue and the month picked, and for an employer by its slug alone", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ ok: true, url: LINK }));
    const { unmount } = render(<QueueTelegramAlert queue="pwd-oews" filingMonth="2026-04" />);
    fireEvent.click(screen.getByRole("button", { name: /Get it on Telegram/ }));
    await screen.findByRole("link", { name: /Open Telegram and tap Start/ });
    expect(fetchMock).toHaveBeenLastCalledWith("/c/queue-alert/telegram", expect.objectContaining({ body: JSON.stringify({ queue: "pwd-oews", filingMonth: "2026-04" }) }));
    unmount();
    render(<EmployerTelegramAlert slug="adobe-inc" />);
    fireEvent.click(screen.getByRole("button", { name: /Get it on Telegram/ }));
    await screen.findByRole("link", { name: /Open Telegram and tap Start/ });
    // Never a name: the route looks it up in our records.
    expect(fetchMock).toHaveBeenLastCalledWith("/c/employer-alert/telegram", expect.objectContaining({ body: JSON.stringify({ employer: "adobe-inc" }) }));
  });

  it("says why when the route refuses, and never follows a link that isn't Telegram's", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ ok: false, message: "That's enough for one hour. Try again later." }, { status: 429 }));
    render(<TelegramAlert path="/case-alert/telegram" fields={{ caseNumber: "x" }} explanation="Words." />);
    fireEvent.click(screen.getByRole("button", { name: /Get it on Telegram/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/enough for one hour/);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ ok: true, url: "https://example.com/elsewhere" }));
    fireEvent.click(screen.getByRole("button", { name: /Get it on Telegram/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/didn't go through/);
    expect(screen.queryByRole("link")).toBeNull();
  });
});
