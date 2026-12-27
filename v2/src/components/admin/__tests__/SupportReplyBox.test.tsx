import { ConvexError } from "convex/values";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const convex = vi.hoisted(() => ({ send: vi.fn(), info: { to: "sample.reader@example.com", name: "Sample", answered: false } }));
vi.mock("convex/react", () => ({ useQuery: () => convex.info, useAction: () => convex.send }));
vi.mock("@convex/_generated/api", () => ({ api: { supportInbox: { replyTo: "replyTo", reply: "reply" } } }));

const { SupportReplyBox } = await import("../SupportReplyBox");

const type = () => fireEvent.change(screen.getByRole("textbox", { name: "Your reply" }), { target: { value: "Here you go" } });
const press = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  convex.send.mockReset().mockResolvedValue(null);
});

describe("the reply box", () => {
  it("never sends on one press", () => {
    render(<SupportReplyBox threadKey="k" newestIn="m1" />);
    type();
    press(/^Send to/);
    expect(convex.send).not.toHaveBeenCalled();
  });

  it("sends to the address shown, then says Sent", async () => {
    render(<SupportReplyBox threadKey="k" newestIn="m1" />);
    type();
    press(/^Send to sample\.reader@example\.com$/);
    press(/^Send now$/);
    expect(convex.send).toHaveBeenCalledWith({ key: "k", to: "sample.reader@example.com", name: "Sample", body: "Here you go", cc: [], bcc: [] });
    expect(await screen.findByText("Sent")).toBeInTheDocument();
  });

  it("names everyone who gets a copy before it sends", () => {
    render(<SupportReplyBox threadKey="k" newestIn="m1" />);
    type();
    fireEvent.change(screen.getByLabelText("Copy to"), { target: { value: "one@example.com, two@example.com" } });
    fireEvent.change(screen.getByLabelText("Blind copy to"), { target: { value: "three@example.com" } });
    press(/^Send to/);
    expect(screen.getByText(/^To sample\.reader@example\.com, copy to one@example\.com, two@example\.com, blind copy to three@example\.com$/)).toBeInTheDocument();
    press(/^Send now$/);
    expect(convex.send).toHaveBeenCalledWith(expect.objectContaining({ cc: ["one@example.com", "two@example.com"], bcc: ["three@example.com"] }));
  });

  it("keeps the words when a send fails, and through a new message", async () => {
    convex.send.mockRejectedValue(new ConvexError("This conversation changed. Open it again before you reply."));
    const { rerender } = render(<SupportReplyBox threadKey="k" newestIn="m1" />);
    type();
    press(/^Send to/);
    press(/^Send now$/);
    expect(await screen.findByRole("alert")).toHaveTextContent("This conversation changed");
    rerender(<SupportReplyBox threadKey="k" newestIn="m2" />);
    expect(screen.getByRole("textbox", { name: "Your reply" })).toHaveValue("Here you go");
  });
});
