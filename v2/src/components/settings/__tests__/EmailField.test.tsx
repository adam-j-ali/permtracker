// @vitest-environment jsdom
/** Changing the account's email in Settings: the two steps, the refusals' places, and stopping the old Google sign-in. */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "../../../../test-utils/render-utils";
import EmailField from "../EmailField";

const calls: Record<string, ReturnType<typeof vi.fn>> = {};
let mine: { open: boolean; hasPassword: boolean; oldGoogle: boolean } | null;
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  const named = (ref: Parameters<typeof getFunctionName>[0]) => calls[getFunctionName(ref)];
  return { useQuery: () => mine, useMutation: named, useAction: named };
});
const signIn = vi.fn();
vi.mock("@convex-dev/auth/react", () => ({ useAuthActions: () => ({ signIn }) }));

beforeEach(() => {
  mine = { open: true, hasPassword: true, oldGoogle: false };
  signIn.mockReset();
  for (const name of ["emailMove:request", "emailMove:confirm", "emailMove:stopOldGoogle"]) calls[name] = vi.fn();
});
const show = () => {
  renderWithProviders(<EmailField email="old@example.com" googlePhoto={false} />);
  return userEvent.setup();
};

describe("EmailField", () => {
  it("takes the new address and the password, then the code", async () => {
    calls["emailMove:request"]!.mockResolvedValueOnce({ ok: false, why: "password", message: "That isn't your password." }).mockResolvedValue({ ok: true });
    calls["emailMove:confirm"]!.mockResolvedValue({ ok: true, email: "new@example.com" });
    const user = show();
    await user.click(screen.getByRole("button", { name: "Change email" }));
    await user.type(screen.getByLabelText(/New email/), "new@example.com");
    await user.type(screen.getByLabelText(/Your password/), "a password");
    await user.click(screen.getByRole("button", { name: "Send me a code" }));
    expect(await screen.findByText("That isn't your password.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Send me a code" }));
    await user.type(await screen.findByLabelText(/Code/), "ABCD2345EFGH");
    await user.click(screen.getByRole("button", { name: "Change my email" }));
    expect(calls["emailMove:request"]).toHaveBeenLastCalledWith({ email: "new@example.com", password: "a password" });
    expect(calls["emailMove:confirm"]).toHaveBeenCalledWith({ code: "ABCD2345EFGH" });
    expect(await screen.findByRole("button", { name: "Change email" })).toBeInTheDocument();
  });

  it("opens on the code the email's button brought, and changes nothing until it's pressed", async () => {
    calls["emailMove:confirm"]!.mockResolvedValue({ ok: true, email: "new@example.com" });
    (window as unknown as Record<string, unknown>).__ptEmailedCode = { use: "email-code", code: "ABCD2345EFGH" };
    const user = show();
    expect(await screen.findByLabelText(/Code/)).toHaveValue("ABCD2345EFGH");
    expect(calls["emailMove:confirm"]).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Change my email" }));
    expect(calls["emailMove:confirm"]).toHaveBeenCalledWith({ code: "ABCD2345EFGH" });
    expect(await screen.findByRole("button", { name: "Change email" })).toBeInTheDocument();
  });

  it("sends an account with no password back through Google", async () => {
    mine = { open: true, hasPassword: false, oldGoogle: false };
    calls["emailMove:request"]!.mockResolvedValue({ ok: false, why: "signin", message: "Sign in with Google again first, so we know it's you." });
    const user = show();
    await user.click(screen.getByRole("button", { name: "Change email" }));
    expect(screen.queryByLabelText(/Your password/)).toBeNull();
    await user.type(screen.getByLabelText(/New email/), "new@example.com");
    await user.click(screen.getByRole("button", { name: "Send me a code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sign in with Google again first, so we know it's you. This account is old@example.com. Another Google account opens a different one.",
    );
    expect(screen.getByText("old@example.com", { selector: "[role=alert] *" })).toHaveAttribute("data-private");
    await user.click(screen.getByRole("button", { name: "Sign in with Google again" }));
    expect(signIn).toHaveBeenCalledWith("google", { redirectTo: "/settings" });
  });

  it("offers to stop the old Google sign-in only once a password works", async () => {
    mine = { open: false, hasPassword: false, oldGoogle: true };
    show();
    expect(screen.getByText("Google sign-in with your old address still works.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Stop signing in/ })).toBeNull();
    expect(screen.getByRole("link", { name: "set a password" })).toHaveAttribute("href", "/reset-password");
  });
});
