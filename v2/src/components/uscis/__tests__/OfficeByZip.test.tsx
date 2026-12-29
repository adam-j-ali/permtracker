// @vitest-environment jsdom
/** A typed ZIP code never leaves the browser whole: the request carries its first three digits and nothing keeps it. */
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OfficeByZip } from "@/components/uscis/OfficeByZip";

const ROW = `${".".repeat(2)}0${".".repeat(97)}`;
const GROUP = {
  asOf: "2026-08-28",
  source: "https://www.uscis.gov/x",
  postedAsOf: "2026-12-01",
  row: ROW,
  answers: [
    {
      code: "HOU",
      office: "Houston, Texas",
      n400: { href: "/n400-by-field-office/houston-texas", time: "7 months" },
      family: { href: null, time: null },
      asylum: { label: "Houston, TX", href: "/uscis-processing-times/i-589" },
    },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe("OfficeByZip", () => {
  it("asks for three digits, keeps the ZIP off the address and storage, and answers from the row", async () => {
    const fetched = vi.fn().mockResolvedValue({ ok: true, json: async () => GROUP });
    vi.stubGlobal("fetch", fetched);
    const stored = vi.spyOn(Storage.prototype, "setItem");
    const before = window.location.href;
    const picked = vi.fn();
    const { container } = render(<OfficeByZip onOffice={picked} />);

    fireEvent.change(screen.getByLabelText("Your ZIP code"), { target: { value: "77002-1234" } });
    await screen.findByText("Houston, Texas");

    expect(fetched).toHaveBeenCalledExactlyOnceWith("/api/uscis-offices/770");
    expect(picked).toHaveBeenCalledWith("HOU");
    expect(window.location.href).toBe(before);
    expect(stored).not.toHaveBeenCalled();
    expect(container.firstElementChild?.className).toContain("ph-no-capture");
    expect(container.querySelector("form")).toBeNull();

    fireEvent.change(screen.getByLabelText("Your ZIP code"), { target: { value: "77099" } });
    expect(await screen.findByText(/isn't on USCIS's list/)).toBeInTheDocument();
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
