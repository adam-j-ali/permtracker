/** The tab an email opened learns the address from the tab that asked for the code, and from nothing else. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { answerCodeTab, askWaitingTab, type WaitingTab } from "@/lib/auth/codeTabs";

const stops: (() => void)[] = [];
afterEach(() => stops.splice(0).forEach((stop) => stop()));
const waiting: WaitingTab = { email: "person@example.com", page: "signup", onward: "/dashboard" };
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe("two tabs and one code", () => {
  it("hands over the address for the same kind of code, once", async () => {
    const asked = vi.fn();
    const heard = vi.fn();
    stops.push(answerCodeTab("code", () => waiting, asked));
    stops.push(askWaitingTab("reset-code", heard));
    await settle();
    expect(asked).not.toHaveBeenCalled();
    stops.push(askWaitingTab("code", heard));
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith(waiting));
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("takes only a page of this site to go on to, and nothing that isn't an answer", async () => {
    const heard = vi.fn();
    stops.push(answerCodeTab("code", () => ({ ...waiting, onward: "//elsewhere.example" }), () => {}));
    stops.push(askWaitingTab("code", heard));
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith({ ...waiting, onward: "/dashboard" }));

    const none = vi.fn();
    stops.push(answerCodeTab("reset-code", () => ({ email: "", page: "reset", onward: "/" }), () => {}));
    stops.push(askWaitingTab("reset-code", none));
    await settle();
    expect(none).not.toHaveBeenCalled();
  });

  it("does nothing in a browser without the channel", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    expect(() => askWaitingTab("code", vi.fn())()).not.toThrow();
    vi.unstubAllGlobals();
  });
});
