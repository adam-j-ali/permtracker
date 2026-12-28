// @vitest-environment jsdom
/** A month picked on the page is carried into the follow, and what's sent is that month, never another. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const address = { current: "" };
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(address.current) }));
vi.mock("@/lib/alertSignupEvent", () => ({ trackAlertSignup: vi.fn() }));
vi.mock("@/lib/funnelEvents", () => ({ useAlertFormTelemetry: () => ({ observe: () => {}, onFocusCapture: () => {} }) }));

const { MonthFollowForm } = await import("../MonthFollowForm");

const FORMS = [{ form: "I-485", name: "I-485, green card", months: ["2025-04", "2025-03"], at: "2025-01", standing: null }];

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud"));
afterEach(() => {
  address.current = "";
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function send(container: HTMLElement) {
  fireEvent.change(container.querySelector('input[type="email"]')!, { target: { value: "a@example.com" } });
  fireEvent.submit(container.querySelector("form")!);
}

describe("MonthFollowForm", () => {
  it("sends the month the reader picked on the page", async () => {
    address.current = "filed=2025-03";
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: true, message: "Check your inbox." }));
    const { container } = render(<MonthFollowForm forms={FORMS} source="uscis-form-page" />);
    expect(container.textContent).toContain("Your I-485, filed in March 2025");
    await send(container);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body)).month).toBe("2025-03");
  });

  it("sends the month its page is marked at", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: true, message: "Check your inbox." }));
    const { container } = render(<MonthFollowForm forms={FORMS} source="uscis-form-page" pageMonth="2025-04" />);
    expect(container.textContent).toContain("Your I-485, filed in April 2025");
    await send(container);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body)).month).toBe("2025-04");
  });

  it("chooses no month the reader didn't, nor one that can't be followed", async () => {
    address.current = "filed=2020-01";
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const { container } = render(<MonthFollowForm forms={FORMS} source="uscis-form-page" />);
    expect((screen.getByLabelText("Month you filed") as HTMLSelectElement).value).toBe("");
    await send(container);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
