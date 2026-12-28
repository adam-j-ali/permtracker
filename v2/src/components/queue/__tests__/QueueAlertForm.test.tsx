// @vitest-environment jsdom
/** A month the page knows is carried into the alert, and what's sent is that month, never another. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/alertSignupEvent", () => ({ trackAlertSignup: vi.fn() }));
vi.mock("@/lib/funnelEvents", () => ({ useAlertFormTelemetry: () => ({ observe: () => {}, onFocusCapture: () => {} }) }));
vi.mock("@/components/tools/QueueEmployerPushAlerts", () => ({ QueuePushAlert: () => null }));
vi.mock("@/components/tools/TelegramAlert", () => ({ QueueTelegramAlert: () => null }));

const { QueueAlertForm } = await import("../QueueAlertForm");
const { PickedFilingMonthProvider, useShareFilingMonth } = await import("../PickedFilingMonth");

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const form = <QueueAlertForm source="test" newestMonth="2026-11" at={{}} />;

async function sentMonth(container: HTMLElement) {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: true, message: "Check your inbox." }));
  fireEvent.change(container.querySelector('input[type="email"]')!, { target: { value: "a@example.com" } });
  fireEvent.submit(container.querySelector("form")!);
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  return JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body)).filingMonth;
}

function Picks({ month }: { month: string | null }) {
  useShareFilingMonth(month);
  return null;
}

describe("QueueAlertForm", () => {
  it("sends the month the page started it on, named over the email", async () => {
    const { container } = render(<QueueAlertForm source="test" newestMonth="2026-11" at={{}} defaultMonth="2025-03" />);
    expect(container.textContent).toContain("Filed March 2025");
    expect(await sentMonth(container)).toBe("2025-03");
  });

  it("sends the month picked in the page's own tool", async () => {
    const { container } = render(
      <PickedFilingMonthProvider>
        <Picks month="2024-07" />
        {form}
      </PickedFilingMonthProvider>,
    );
    expect(await sentMonth(container)).toBe("2024-07");
  });

  it("leaves a wage queue nobody picked open beside the folded month", () => {
    const { container } = render(<QueueAlertForm source="test" newestMonth="2026-11" at={{}} queue="pwd-oews" allowPwdChoice defaultMonth="2025-03" />);
    expect(screen.getByLabelText("Which prevailing wage queue").closest("details")).toBeNull();
    expect(container.querySelector("details")!.textContent).toContain("Filed March 2025");
  });

  it("starts on no month when nobody picked one, or the page's can't be listed", () => {
    render(<QueueAlertForm source="test" newestMonth="2026-11" at={{}} defaultMonth="2018-01" />);
    expect((screen.getByLabelText(/Month your case was filed/) as HTMLSelectElement).value).toBe("");
  });
});
