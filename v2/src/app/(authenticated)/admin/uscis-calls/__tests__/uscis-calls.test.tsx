/** /admin/uscis-calls: not there for anyone but the admin, or while the demo is closed; and what the admin sees. */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ open: true, admin: true, cookie: false, read: vi.fn() }));
vi.mock("@/lib/uscis/sandboxSession", () => ({
  isAdminSession: async () => state.admin,
  browserAskedForSandbox: async () => state.cookie,
}));
vi.mock("@/lib/uscis/demoOpen", () => ({ sandboxDemoOpen: () => state.open }));
vi.mock("@/lib/uscis/callLog", () => ({ readSandboxCalls: state.read }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/uscis-calls",
  useSearchParams: () => new URLSearchParams(),
}));

import Page from "../page";

const CALL = {
  at: Date.parse("2026-12-28T15:00:00Z"), source: "lookup", method: "GET", host: "api-int.uscis.gov", path: "/case-status/EAC********03",
  status: 404, ms: 210, sent: { authorization: "Bearer (hidden)", demo_id: "1234" }, received: { "content-type": "application/json" },
};

beforeEach(() => {
  Object.assign(state, { open: true, admin: true, cookie: false });
  state.read.mockReset().mockResolvedValue([CALL]);
});

describe("/admin/uscis-calls", () => {
  it.each([["anyone but the admin", { admin: false }], ["the admin while the demo is closed", { open: false }]])("isn't there for %s, and reads nothing", async (_who, change) => {
    Object.assign(state, change);
    await expect(Page()).rejects.toThrow("NOT_FOUND");
    expect(state.read).not.toHaveBeenCalled();
  });

  it("shows each call's Eastern time, path, status and headers", async () => {
    render(await Page());
    const table = screen.getByRole("table");
    for (const text of ["Dec 28, 10:00:00 AM EST", "/case-status/EAC********03", "404, 210 ms", "Bearer (hidden)", "demo_id: 1234"]) expect(table).toHaveTextContent(text);
    expect(screen.getByRole("button", { name: "Use the test system" })).toBeInTheDocument();
  });

  it("offers the way back and the lookup once this browser is on the test system", async () => {
    state.cookie = true;
    render(await Page());
    expect(screen.getByRole("button", { name: "Switch back" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the lookup" })).toHaveAttribute("href", "/uscis-case-status");
  });

  it("says the list couldn't be read, never that there were no calls", async () => {
    state.read.mockRejectedValue(new Error("down"));
    render(await Page());
    expect(screen.getByRole("alert")).toHaveTextContent("couldn't be read");
  });
});
