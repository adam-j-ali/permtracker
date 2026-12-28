// @vitest-environment jsdom
/** A line the page or link already names is carried into the alert, and what's sent is that line. */
import { fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/alertSignupEvent", () => ({ trackAlertSignup: vi.fn() }));
vi.mock("@/lib/funnelEvents", () => ({ useAlertFormTelemetry: () => ({ observe: () => {}, onFocusCapture: () => {} }) }));
vi.mock("@/components/tools/BulletinPushAlert", () => ({ BulletinPushAlert: () => null }));
vi.mock("@/components/tools/TelegramAlert", () => ({ BulletinTelegramAlert: () => null }));

const { BulletinAlertForm } = await import("../BulletinAlertForm");

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("BulletinAlertForm", () => {
  it("names the line it's given over the email, and follows that line", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: true, message: "Check your inbox." }));
    const { container } = render(<BulletinAlertForm source="test" initialCategory="EB3" initialCountry="china" />);
    expect(container.textContent).toContain("China, Final action");
    fireEvent.change(container.querySelector('input[type="email"]')!, { target: { value: "a@example.com" } });
    fireEvent.submit(container.querySelector("form")!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body));
    expect([body.category, body.country]).toEqual(["EB3", "china"]);
  });

  it("leaves the boxes open when only the category is known", () => {
    const { container } = render(<BulletinAlertForm source="test" initialCategory="EB1" />);
    expect(container.querySelector("details.group\\/phonefold")).toBeNull();
  });
});
