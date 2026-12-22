import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { getFunctionName, type FunctionReference } from "convex/server";

let extension: unknown;
let reading: unknown;
vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">) =>
    ({ "extensionLink:mine": extension, "uscisAccountReads:pasteSaveIsOpen": true })[getFunctionName(ref)] ?? (getFunctionName(ref) === "uscisAccountReads:mine" ? reading : undefined),
  useMutation: () => vi.fn(),
}));
vi.mock("@/components/settings/ExtensionSection", () => ({ default: () => null }));
vi.mock("@/components/settings/UscisReadingSection", () => ({ default: () => null }));

import UscisAccountTab from "../UscisAccountTab";

afterEach(cleanup);

describe("Settings' USCIS account tab", () => {
  it("says what it's for and takes a paste right there when nothing is connected", () => {
    extension = { browsers: 0 };
    reading = { open: false, on: false, reads: [] };
    render(<UscisAccountTab />);
    expect(screen.getByRole("heading", { name: "Your USCIS account" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add from your USCIS account" })).toBeInTheDocument();
  });

  it("leaves the tab to the extension once it's signed in on a browser", () => {
    extension = { browsers: 1 };
    reading = { open: false, on: false, reads: [] };
    render(<UscisAccountTab />);
    expect(screen.queryByRole("heading", { name: "Your USCIS account" })).toBeNull();
  });

  it("leaves the tab to the reading once it's on", () => {
    extension = { browsers: 0 };
    reading = { open: true, on: true, reads: [] };
    render(<UscisAccountTab />);
    expect(screen.queryByRole("heading", { name: "Your USCIS account" })).toBeNull();
  });

  it("shows nothing while either answer is loading, so the empty state never flashes", () => {
    extension = undefined;
    reading = { open: false, on: false, reads: [] };
    render(<UscisAccountTab />);
    expect(screen.queryByRole("heading", { name: "Your USCIS account" })).toBeNull();
  });
});
