import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { AskedBlocksList, readAskedBlocks } from "../AskedBlocksList";

const STANDING = {
  ok: true,
  votes: 3,
  doneAt: null,
  joining: false,
  position: 2,
  status: "waiting",
  handed: 0,
  inLine: 4,
  running: true,
  etaMinutes: 90,
};

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  window.localStorage.clear();
  fetchMock.mockReset().mockImplementation(async () => new Response(JSON.stringify(STANDING), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.localStorage.clear();
});

describe("AskedBlocksList", () => {
  it("shows nothing when this browser asked for no block", () => {
    const { container } = render(<AskedBlocksList />);
    expect(container).toBeEmptyDOMElement();
  });

  it("reads only the blocks this browser asked for, in order", () => {
    window.localStorage.setItem("ptBlockAsked:IOE09366", "Sun Nov 29 2026");
    window.localStorage.setItem("ptBlockAsked:IOE09351", "Fri Nov 27 2026");
    window.localStorage.setItem("ptBlockAsked:not-a-block", "x");
    window.localStorage.setItem("somethingElse", "y");
    expect(readAskedBlocks().map((a) => a.block)).toEqual(["IOE09351", "IOE09366"]);
  });

  it("lists each block with the day it was asked and where it stands now", async () => {
    window.localStorage.setItem("ptBlockAsked:IOE09351", "Fri Nov 27 2026");
    render(<AskedBlocksList />);
    expect(screen.getByRole("link", { name: "IOE09351" })).toHaveAttribute("href", "/uscis-receipt-blocks/IOE09351");
    expect(screen.getByText(/asked November 27, 2026/)).toBeInTheDocument();
    expect(await screen.findByText("2nd in line. Done in about 2 hours. 3 people have asked for it.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/c/block-queue?block=IOE09351", expect.anything());
  });

  it("takes a block off this browser's list", async () => {
    window.localStorage.setItem("ptBlockAsked:IOE09351", "Fri Nov 27 2026");
    render(<AskedBlocksList />);
    fireEvent.click(screen.getByRole("button", { name: "Remove IOE09351 from this list" }));
    expect(window.localStorage.getItem("ptBlockAsked:IOE09351")).toBeNull();
    expect(screen.queryByRole("link", { name: "IOE09351" })).toBeNull();
  });
});
