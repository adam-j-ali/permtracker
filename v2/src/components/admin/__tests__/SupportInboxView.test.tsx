import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Message, ThreadRow } from "@/lib/admin/supportInbox";
import { SupportInboxView, type SupportInboxViewProps } from "../SupportInboxView";

const row: ThreadRow = {
  key: "t1",
  newest: "m1",
  name: "Sample Reader",
  address: "sample.reader@example.com",
  subject: "A question",
  snippet: "Hello there",
  at: 1_790_000_000_000,
  count: 1,
  unread: true,
  replied: false,
  held: false,
  deleted: false,
};

const message: Message = {
  id: "m1",
  way: "in",
  name: "Sample Reader",
  address: "sample.reader@example.com",
  to: "support@example.com",
  cc: [],
  bcc: [],
  at: 1_790_000_000_000,
  subject: "A question",
  text: "<img src=x onerror=alert(1)><a href=\"https://example.com\">click</a> https://example.com/x",
  original: null,
};

function draw(over: Partial<SupportInboxViewProps> = {}) {
  const props: SupportInboxViewProps = {
    folder: "open",
    onFolder: vi.fn(),
    q: "",
    onSearch: vi.fn(),
    rows: [row],
    unread: 1,
    page: 1,
    hasPrevious: false,
    hasNext: false,
    onPrevious: vi.fn(),
    onNext: vi.fn(),
    openKey: "t1",
    openRow: row,
    onOpen: vi.fn(),
    messages: [message],
    onSetRead: vi.fn(async () => {}),
    onAllRead: vi.fn(async () => {}),
    onAct: vi.fn(async () => {}),
    size: { size: 10, setSize: vi.fn(), options: [10, 25, 50] },
    ...over,
  };
  return { props, ...render(<SupportInboxView {...props} />) };
}

describe("the mail screen", () => {
  it("shows a message as text only: no element or link is made from what someone sent", () => {
    const { container } = draw();
    expect(container.textContent).toContain(message.text);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
  });

  it("marks every name, address, subject and text for the screen-sharing mask", () => {
    const { container } = draw();
    const clone = container.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("[data-private]").forEach((el) => el.remove());
    for (const private_ of ["Sample Reader", "sample.reader@example.com", "A question", "Hello there", "onerror"]) {
      expect(clone.textContent).not.toContain(private_);
    }
  });

  it("marks all read", () => {
    const { props } = draw();
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    expect(props.onAllRead).toHaveBeenCalledOnce();
  });

  it("acts on the picked rows alone, and asks before anything is erased", async () => {
    const two = { ...row, key: "t2", newest: "m2", name: "Second Reader", deleted: true };
    const { props } = draw({ folder: "trash", rows: [{ ...row, deleted: true }, two], openKey: null, openRow: null });
    fireEvent.click(screen.getByRole("checkbox", { name: /Second Reader/ }));
    fireEvent.click(screen.getByRole("button", { name: "Delete for good" }));
    expect(props.onAct).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Keep it" }));
    fireEvent.click(screen.getByRole("button", { name: "Put back" }));
    await waitFor(() => expect(props.onAct).toHaveBeenCalledWith(["t2"], "restore"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Pick all 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete for good" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(props.onAct).toHaveBeenLastCalledWith(["t1", "t2"], "purge"));
  });
});
