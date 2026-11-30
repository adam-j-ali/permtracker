import { describe, expect, it, vi } from "vitest";

import { viewEl, signedOutEl } from "../src/view";

describe("the popup's cards", () => {
  it("sets every value as text, opens every link in a new tab, and asks a signed-out reader to sign in to watch", () => {
    const onSignIn = vi.fn();
    const card = viewEl(
      document,
      {
        kicker: "PERM",
        title: "<img src=x onerror=alert(1)>",
        status: { text: "Analyst Review", tint: "wait" },
        rows: [{ label: "Filed", value: "Feb 14, 2026" }],
        links: [{ href: "https://permtracker.app/perm-case-status?case=G-100-26045-123456", text: "See the case page" }],
        watch: { kind: "case", number: "G-100-26045-123456" },
        asOf: "DOL's status as of Nov 28, 2026",
      },
      { signedIn: false, onSignIn, onWatch: vi.fn() },
    );
    expect(card.querySelector("img")).toBeNull();
    expect(card.querySelector("h2")?.textContent).toBe("<img src=x onerror=alert(1)>");
    expect(card.querySelector(".pill")?.className).toBe("pill tint-wait");
    const a = card.querySelector("a")!;
    expect([a.target, a.rel]).toEqual(["_blank", "noopener noreferrer"]);
    const b = card.querySelector("button")!;
    expect(b.textContent).toBe("Sign in to watch it");
    b.click();
    expect(onSignIn).toHaveBeenCalledOnce();
  });

  it("offers sign-in on the signed-out panel, with its reason when there is one", () => {
    const onSignIn = vi.fn();
    const panel = signedOutEl(document, onSignIn, "Sign-in was cancelled.");
    expect(panel.querySelector('[role="alert"]')?.textContent).toBe("Sign-in was cancelled.");
    panel.querySelector("button")!.click();
    expect(onSignIn).toHaveBeenCalledOnce();
  });
});
