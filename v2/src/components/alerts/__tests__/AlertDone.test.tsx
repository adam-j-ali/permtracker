import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { HANDED_EMAIL_KEY } from "@/lib/auth/handedEmail";
import { AlertDone } from "../AlertParts";

/**
 * Every alert form ends on the same line. People who follow a receipt, a case or an employer by email asked for
 * accounts (Dec 8 2026: all 125 followed receipts were email-only, none tied to an account), so the line offers one
 * with the address they just typed. The address goes to the sign-up page through this tab's session storage, never in
 * the link.
 */
afterEach(() => window.sessionStorage.clear());

describe("AlertDone", () => {
  it("offers a free account for the address just used, and hands it to sign-up without putting it in the link", () => {
    render(<AlertDone message="Check your email." email="someone@example.com" />);
    const link = screen.getByRole("link", { name: "Make a free account" });
    expect(link.getAttribute("href")).toBe("/signup");
    expect(link.getAttribute("href")).not.toContain("example.com");
    fireEvent.click(link);
    expect(window.sessionStorage.getItem(HANDED_EMAIL_KEY)).toBe("someone@example.com");
    window.sessionStorage.clear();
    const signIn = screen.getByRole("link", { name: "sign in" });
    fireEvent.click(signIn);
    expect(signIn.getAttribute("href")).toBe("/login");
    expect(window.sessionStorage.getItem(HANDED_EMAIL_KEY)).toBe("someone@example.com");
  });

  it("names the address and takes a wrong one back to the form", () => {
    const fix = vi.fn();
    render(<AlertDone message="Check your email." email="someone@example.com" onFix={fix} />);
    expect(document.body.textContent).toContain("The confirmation goes to someone@example.com.");
    fireEvent.click(screen.getByRole("button", { name: "Wrong address? Change the address" }));
    expect(fix).toHaveBeenCalledOnce();
  });

  it("offers nothing without an address", () => {
    render(<AlertDone message="Check your email." />);
    expect(screen.queryByRole("link", { name: "Make a free account" })).toBeNull();
  });
});
