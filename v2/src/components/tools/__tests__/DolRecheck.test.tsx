import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DolRecheck } from "../DolRecheck";

afterEach(() => vi.unstubAllGlobals());

describe("the check-again button on an appealed case", () => {
  it("says what the last check found, then what DOL answers now, with the number in the body alone", async () => {
    const fetched = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ ok: true, status: "BALCA APPEALS", moved: false, checkedAt: Date.parse("2026-12-24T17:30:00Z") })));
    vi.stubGlobal("fetch", fetched);
    render(<DolRecheck caseNumber="G-100-26001-000001" status="BALCA Appeals" checkedOn="December 23, 2026" />);
    expect(screen.getByRole("status")).toHaveTextContent("Our last check found BALCA Appeals on December 23, 2026.");
    fireEvent.click(screen.getByRole("button", { name: "Check with DOL now" }));
    expect(await screen.findByText(/checked with DOL at 12:30 PM ET\./)).toBeInTheDocument();
    expect(fetched.mock.calls[0]![0]).toBe("/api/dol-recheck");
    expect(String(fetched.mock.calls[0]![1]?.body)).toContain("G-100-26001-000001");
  });

  it("says DOL didn't answer when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    render(<DolRecheck caseNumber="G-100-26001-000001" status="BALCA Appeals" checkedOn={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Check with DOL now" }));
    expect(await screen.findByText("DOL didn’t answer. Try again in a minute.")).toBeInTheDocument();
  });
});
