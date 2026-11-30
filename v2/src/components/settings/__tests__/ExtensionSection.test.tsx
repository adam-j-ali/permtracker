import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

let mine: { browsers: number } | null | undefined = undefined;
vi.mock("convex/react", () => ({ useQuery: () => mine }));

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
  });
});
