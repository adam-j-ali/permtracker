import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getBlockFiguresFor, getBlockMix } from "@/lib/db/uscisSample";

import { QueuedBlockLine } from "../QueuedBlockLine";

vi.mock("@/lib/db/uscisSample", () => ({ getBlockMix: vi.fn(), getBlockFiguresFor: vi.fn() }));

const rows = (approved: number) => ({
  as_of: "2026-12-24",
  byForm: { "I-765": [{ grp: "approved", status: "", n: approved }, { grp: "waiting", status: "", n: 500 }, { grp: "rfe", status: "", n: 40 }] },
});

describe("QueuedBlockLine", () => {
  beforeEach(() => {
    vi.mocked(getBlockFiguresFor).mockResolvedValue({});
  });

  it("counts the block's approved and open cases with their day", async () => {
    vi.mocked(getBlockMix).mockResolvedValue(rows(1204));
    render(await QueuedBlockLine({ receipt: "IOE0937712345" }));
    expect(screen.getByText(/checked 1,744 cases there, 1,204 approved and 540 still open, as of/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the block" })).toHaveAttribute("href", "/uscis-receipt-blocks/IOE09377");
  });

  it("says nothing for a block with too few checked cases", async () => {
    vi.mocked(getBlockMix).mockResolvedValue({ as_of: "2026-12-24", byForm: { "I-765": [{ grp: "approved", status: "", n: 3 }] } });
    expect(await QueuedBlockLine({ receipt: "IOE0937712345" })).toBeNull();
  });
});
