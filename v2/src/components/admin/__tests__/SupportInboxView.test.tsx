import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Message, ThreadRow } from "@/lib/admin/supportInbox";
import { SupportInboxView, type SupportInboxViewProps } from "../SupportInboxView";

const row: ThreadRow = {
  key: "t1",
  name: "Sample Reader",
  address: "sample.reader@example.com",
  subject: "A question",
  snippet: "Hello there",
  at: 1_790_000_000_000,
  count: 1,
  unread: true,
  replied: false,
  held: false,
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
    onNotSpam: vi.fn().mockResolvedValue(null),
    onSpam: vi.fn().mockResolvedValue(null),
    onDelete: vi.fn().mockResolvedValue(null),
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

  it("deletes held mail only on a second press, and offers nothing more once it's sent on", async () => {
    const { props } = draw({ openRow: { ...row, held: true } });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(props.onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    fireEvent.click(screen.getByRole("button", { name: "Not spam" }));
    await waitFor(() => expect(props.onNotSpam).toHaveBeenCalledWith("m1"));
    await screen.findByText("Sending to your inbox");
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });
});
