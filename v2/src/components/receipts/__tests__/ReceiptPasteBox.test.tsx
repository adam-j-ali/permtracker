import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { receiptsInText } from "@convex/lib/receiptPaste";
import { pasteSaid, ReceiptPasteBox } from "../ReceiptPasteBox";

const add = vi.fn();
vi.mock("convex/react", () => ({ useMutation: () => add }));
vi.mock("@convex/_generated/api", () => ({ api: { receiptPaste: { add: "receiptPaste:add" } } }));

const ROOM = { email: "owner@example.com", verified: true, left: 100 };
const NONE = { added: 0, already: 0, unreadable: 0, overLimit: 0, full: 0 };
const n = (i: number) => `LIN59${String(i).padStart(8, "0")}`;
const box = () => screen.getByLabelText("Paste your receipt numbers");

beforeEach(() => {
  add.mockReset().mockResolvedValue({ ...NONE, added: 2 });
});

describe("the receipt numbers in pasted text", () => {
  it("reads each once, whatever sits between and inside them", () => {
    expect(receiptsInText("Client A: lin5900000001, LIN-59-000-00002\nLIN 59 00000003;LIN5900000001 G-100-59001-123456")).toEqual([n(1), n(2), n(3)]);
  });
  it("never cuts a longer number down to a receipt, nor joins two lines", () => {
    expect(receiptsInText("LIN59000000012 XLIN5900000001 LIN59000\n00001")).toEqual([]);
  });
});

describe("ReceiptPasteBox", () => {
  it("sends only the numbers it read, and says what happened", async () => {
    render(<ReceiptPasteBox room={ROOM} />);
    fireEvent.change(box(), { target: { value: `Someone's name ${n(1)}\n${n(2)}` } });
    fireEvent.click(screen.getByText("Follow 2 numbers by email"));
    await waitFor(() => expect(screen.getByText(/We'll email owner@example.com when USCIS changes the status of those 2 receipts\./)).toBeInTheDocument());
    expect(add).toHaveBeenCalledWith({ receipts: [n(1), n(2)] });
    expect(box()).toHaveValue("");
  });

  it("adds the first 50 and keeps the rest in the box", async () => {
    render(<ReceiptPasteBox room={ROOM} />);
    fireEvent.change(box(), { target: { value: Array.from({ length: 52 }, (_, i) => n(i + 1)).join(" ") } });
    fireEvent.click(screen.getByText("Follow 50 numbers by email"));
    await waitFor(() => expect(box()).toHaveValue(`${n(51)}\n${n(52)}`));
    expect(add.mock.calls[0]![0].receipts).toHaveLength(50);
  });

  it("keeps what was typed when the save fails", async () => {
    add.mockRejectedValue(new Error("offline"));
    render(<ReceiptPasteBox room={ROOM} />);
    fireEvent.change(box(), { target: { value: n(1) } });
    fireEvent.click(screen.getByText("Follow 1 number by email"));
    await waitFor(() => expect(screen.getByText(/couldn't be added/)).toBeInTheDocument());
    expect(box()).toHaveValue(n(1));
  });

  it("offers no box to an address nobody has proved", () => {
    render(<ReceiptPasteBox room={{ ...ROOM, verified: false, left: 0 }} />);
    expect(screen.queryByLabelText("Paste your receipt numbers")).toBeNull();
  });

  it("says each thing that happened, and nothing for what didn't", () => {
    expect(pasteSaid({ ...NONE, already: 1 }, "a@b.co")).toBe("You already follow 1 number.");
    expect(pasteSaid({ ...NONE, overLimit: 2, full: 1 }, "a@b.co")).toMatch(/^We left out 2 numbers: .* We couldn't add 1 number: /);
  });
});
