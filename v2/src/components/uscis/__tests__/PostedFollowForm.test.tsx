// @vitest-environment jsdom
/**
 * The posted time follow's form: a form page's follow names the form alone, a field office page's names the office
 * too, and the server's own reply replaces the form.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/alertSignupEvent", () => ({ trackAlertSignup: vi.fn() }));
vi.mock("@/lib/funnelEvents", () => ({ useAlertFormTelemetry: () => ({ observe: () => {}, onFocusCapture: () => {} }) }));

const { PostedFollowForm } = await import("../PostedFollowForm");

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** A paragraph by its whole text: form names sit in their own unbreakable spans inside it. */
const para = (text: string) => screen.getByText((_, el) => el?.tagName === "P" && el.textContent === text);

async function submit(container: HTMLElement, email: string) {
  fireEvent.change(container.querySelector('input[type="email"]')!, { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: "Email me" }));
}

describe("PostedFollowForm", () => {
  it("follows a form's posted time from its page", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: true, message: "Check your inbox to confirm." }));
    const { container } = render(<PostedFollowForm form="I-485" source="uscis-form-page" />);
    expect(para("Email me when USCIS posts a new time for the I-485")).toBeTruthy();
    expect(screen.getByLabelText("Your email address")).toBeTruthy();
    await submit(container, "a@example.com");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("/c/posted-alert/subscribe");
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ email: "a@example.com", form: "I-485", source: "uscis-form-page" });
    await waitFor(() => expect(screen.getByText("Check your inbox to confirm.")).toBeTruthy());
  });

  it("follows a field office's own time from its page", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: true, message: "Check your inbox to confirm." }));
    const { container } = render(<PostedFollowForm form="I-485" office={{ code: "HOU", name: "Houston" }} source="i485-field-office-page" />);
    expect(para("Email me when USCIS posts a new I-485 time for Houston")).toBeTruthy();
    await submit(container, "b@example.com");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ email: "b@example.com", form: "I-485", office: "HOU", source: "i485-field-office-page" });
  });

  it("follows the form picked on a page that lists several, and never the place", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: true, message: "Check your inbox to confirm." }));
    const { container } = render(<PostedFollowForm form="I-130" choices={["I-130", "I-765"]} source="uscis-center-page" />);
    fireEvent.change(screen.getByLabelText("Which form?"), { target: { value: "I-765" } });
    expect(para("Email me when USCIS posts a new time for the I-765")).toBeTruthy();
    expect(container.textContent).toContain("when the I-765 time changes at any place USCIS times it, until you stop");
    await submit(container, "c@example.com");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ email: "c@example.com", form: "I-765", source: "uscis-center-page" });
  });
});
