import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { getFunctionName } from "convex/server";

let mine: { browsers: number } | null | undefined = undefined;
let uses: { use: string; on: boolean; ask: boolean }[] = [];
vi.mock("convex/react", () => ({
  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "savedFactUses:mine" ? uses : mine),
  useMutation: () => vi.fn(),
}));

import ExtensionSection from "../ExtensionSection";

afterEach(cleanup);

describe("ExtensionSection", () => {
  it("shows nothing until a browser has signed in", () => {
    for (const v of [undefined, null, { browsers: 0 }]) {
      mine = v;
      const { container } = render(<ExtensionSection />);
      expect(container.textContent).toBe("");
      cleanup();
    }
  });

  it("counts the browsers and links the page that signs them out", () => {
    mine = { browsers: 2 };
    render(<ExtensionSection />);
    expect(screen.getByText("Signed in on 2 browsers.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See or sign out the browsers" }).getAttribute("href")).toBe("/settings/extension");
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("asks an account from before whether the priority date may show there", () => {
    mine = { browsers: 1 };
    uses = [{ use: "priorityOutside", on: false, ask: true }];
    render(<ExtensionSection />);
    expect(screen.getByRole("group", { name: "Show your priority date in Telegram and the Chrome extension?" })).toBeTruthy();
    uses = [];
  });
});
