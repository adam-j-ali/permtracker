import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/search/courtPageList", () => ({
  useCourtPages: (enabled: boolean) => ({
    ready: enabled,
    failed: false,
    list: enabled
      ? [
          { kind: "court", name: "Annandale, Virginia", href: "/immigration-courts/annandale-virginia", n: 41000 },
          { kind: "judge", name: "Ann Example", href: "/immigration-judges/ann-example", n: 310 },
        ]
      : [],
  }),
}));

import { CourtFindBox } from "../CourtFindBox";

describe("the court and judge box", () => {
  beforeEach(() => push.mockReset());

  it("opens the page of the court whose name was typed, on Enter", () => {
    render(<CourtFindBox first="court" />);
    const box = screen.getByRole("combobox", { name: "City, court or judge" });
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "annandale" } });
    expect(screen.getByRole("option", { name: /Annandale, Virginia/ }).textContent).toContain("41,000 cases waiting");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(push.mock.calls[0]?.[0]).toBe("/immigration-courts/annandale-virginia");
  });

  it("puts judges first on the judges' page", () => {
    render(<CourtFindBox first="judge" />);
    const box = screen.getByRole("combobox");
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "ann" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent?.split(" ")[0])).toEqual(["Ann", "Annandale,"]);
  });

  it("says so when no name matches, and still sends the words to the decisions' search", () => {
    const { container } = render(<CourtFindBox first="court" />);
    const box = screen.getByRole("combobox");
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: "zzqx" } });
    expect(screen.getByRole("status").textContent).toContain("No court or judge has that name");
    expect(container.querySelector("form")?.getAttribute("action")).toBe("/immigration-courts/explore");
  });
});
