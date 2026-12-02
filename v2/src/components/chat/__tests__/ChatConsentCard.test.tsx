import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ChatConsentCard } from "../ChatConsentCard";

/**
 * The chat's one-time "I agree" (Privacy Policy section 6): it says plainly what happens to what's typed, saves the
 * yes, says so when the save fails, and the chat route sends nothing to a model before it.
 */
describe("ChatConsentCard", () => {
  it("says who reads what's typed, and links the policy", () => {
    render(<ChatConsentCard onAccept={vi.fn(async () => undefined)} />);
    expect(screen.getByRole("heading", { name: "Before your first message" })).toBeTruthy();
    expect(screen.getByText(/Google may use what it.s sent to improve its products and people at Google may read it/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "What the Privacy Policy says" }).getAttribute("href")).toBe("/privacy#ai-chat-assistant");
  });

  it("saves the yes when the button is pressed", async () => {
    const onAccept = vi.fn(async () => undefined);
    render(<ChatConsentCard onAccept={onAccept} />);
    fireEvent.click(screen.getByRole("button", { name: "I agree" }));
    await waitFor(() => expect(onAccept).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says so when the yes didn't save", async () => {
    render(<ChatConsentCard onAccept={vi.fn(async () => Promise.reject(new Error("offline")))} />);
    fireEvent.click(screen.getByRole("button", { name: "I agree" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});

describe("the chat route and the consent", () => {
  const route = readFileSync(join(process.cwd(), "src/app/api/chat/route.ts"), "utf8");

  it("reads the consent before anything reaches a model, refusing without it and on a failed read", () => {
    const at = route.indexOf("api.users.getAiChatConsent");
    expect(at).toBeGreaterThan(-1);
    // Before the first call that would hand the message to a provider.
    for (const later of ["streamText(", "createCacheStats()"]) {
      const i = route.indexOf(later);
      if (i > -1) expect(at, later).toBeLessThan(i);
    }
    expect(route).toMatch(/if \(consent === undefined\)[\s\S]{0,200}status: 503/);
    expect(route).toMatch(/if \(!consent\?\.accepted\)[\s\S]{0,200}chat_consent_required[\s\S]{0,120}status: 403/);
  });
});
