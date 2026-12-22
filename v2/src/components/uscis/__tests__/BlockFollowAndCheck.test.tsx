import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BlockFollowAndCheck } from "../BlockFollowAndCheck";

/** One button follows the block and asks for its check; unticked it only follows; the check needs no email. */

let posts: { url: string; body: Record<string, unknown> }[] = [];
let standing: Record<string, unknown> = {};
const base = { ok: true, votes: 0, doneAt: null, joining: false, position: null, status: null, handed: 0, inLine: 0, running: true, etaMinutes: null };

beforeEach(() => {
  posts = [];
  standing = base;
  window.localStorage.clear();
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  vi.stubGlobal("fetch", async (url: string, init?: { method?: string; body?: string }) => {
    if (init?.method === "POST") posts.push({ url, body: JSON.parse(init.body ?? "{}") });
    const body = url.includes("/block-queue") ? standing : { ok: true, message: "Thanks." };
    return { ok: true, status: 200, json: async () => body } as Response;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const show = (again = false) => render(<BlockFollowAndCheck block="IOE09366" again={again} source="test" />);
const send = async (name: string) => {
  fireEvent.change(screen.getByLabelText("Your email address"), { target: { value: "a@example.com" } });
  fireEvent.click(screen.getByRole("button", { name }));
  await waitFor(() => expect(posts.some((p) => p.url.includes("/block-alert/subscribe"))).toBe(true));
};
const asked = () => posts.filter((p) => p.url.includes("/block-request")).map((p) => p.body);

describe("following a block and asking for its check", () => {
  it("does both with one press", async () => {
    show();
    await send("Follow and check");
    await waitFor(() => expect(asked()).toEqual([{ block: "IOE09366" }]));
  });

  it("only follows when the check is unticked", async () => {
    show();
    fireEvent.click(screen.getByRole("checkbox", { name: /Check every number in it/ }));
    await send("Follow");
    expect(asked()).toEqual([]);
  });

  it("asks without an email", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Check it without an email" }));
    await waitFor(() => expect(asked()).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Check it without an email" })).toBeNull());
    expect(posts.some((p) => p.url.includes("subscribe"))).toBe(false);
  });

  it("offers no new check within a week of the last full one", async () => {
    standing = { ...base, doneAt: Date.now() - 86_400_000 };
    show(true);
    await screen.findByText(/^Checked in full on/);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Follow" })).toBeTruthy();
  });
});
