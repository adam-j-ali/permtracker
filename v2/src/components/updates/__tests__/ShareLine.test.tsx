import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { splitShareLine } from "@/lib/shareWords";
import { ShareLine } from "../ShareLine";

const LINE = "DOL certified 570 PERM cases on Tuesday, December 22. 28 denied. Every case: permtracker.app/perm-updates/2026-12-22";

describe("splitShareLine", () => {
  it("takes the words apart from the page, without the label that only introduces it", () => {
    expect(splitShareLine(LINE)).toEqual({ words: "DOL certified 570 PERM cases on Tuesday, December 22. 28 denied.", path: "/perm-updates/2026-12-22" });
    expect(splitShareLine("IOE09360, I-485: 12,091 cases. 47% approved. permtracker.app/uscis-receipt-blocks/IOE09360#i-485")).toEqual({
      words: "IOE09360, I-485: 12,091 cases. 47% approved.",
      path: "/uscis-receipt-blocks/IOE09360#i-485",
    });
    expect(splitShareLine("A DOL H-1B LCA: Certified, decided July 9, 2026. https://permtracker.app/lca-cases")).toEqual({
      words: "A DOL H-1B LCA: Certified, decided July 9, 2026.",
      path: "/lca-cases",
    });
  });

  it("leaves a line with no address of ours whole", () => {
    expect(splitShareLine("Nothing to open here.")).toEqual({ words: "Nothing to open here.", path: null });
    expect(splitShareLine("")).toEqual({ words: "", path: null });
  });
});

describe("the three app links", () => {
  it("are out of a phone's way, where the share sheet stands in, and carry the line", () => {
    render(<ShareLine line={LINE} day="2026-12-22" />);
    const telegram = screen.getByRole("link", { name: /^Telegram/ });
    const classes = telegram.className.split(/\s+/);
    expect(classes).toContain("hidden");
    // The button's own display would win over "hidden" if both were left in.
    expect(classes).not.toContain("inline-flex");
    const url = new URL(telegram.getAttribute("href")!);
    expect(url.searchParams.get("url")).toBe("https://permtracker.app/perm-updates/2026-12-22");
    expect(url.searchParams.get("text")).toBe("DOL certified 570 PERM cases on Tuesday, December 22. 28 denied.");
  });

  it("aren't offered a second time where the page's own share row follows", () => {
    render(<ShareLine line={LINE} day="2026-12-22" apps={false} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: /copy this line/i })).toBeInTheDocument();
  });
});
