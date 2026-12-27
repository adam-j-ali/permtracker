import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { ALERT_ROUTES, CHANNEL_WORDS } from "@convex/lib/alertRoutes";

const latest = {
  watch: { down: true, since: 1_796_043_600_000, reason: "the server's disk is 93% full", blips: [] },
  errors: [],
  report: null,
};
vi.mock("convex/react", () => ({ useQuery: () => latest }));

const { AlertRoutesPanel } = await import("../AlertRoutesPanel");

describe("AlertRoutesPanel", () => {
  it("tells what's on now first, then every kind in the routing list under its channel", () => {
    render(<AlertRoutesPanel />);
    const disk = "The server's own report says its disk is 90% full or more.";
    const now = screen.getByRole("heading", { level: 3, name: "On now or lately" }).parentElement!;
    expect(within(now).getByText(disk)).toBeInTheDocument();
    expect(within(now).getByText(/On since Mon Nov 30, 8:00 AM EST: the server's disk is 93% full\./)).toBeInTheDocument();
    for (const [channel, words] of Object.entries(CHANNEL_WORDS)) {
      const kinds = ALERT_ROUTES.filter((r) => r.channel === channel);
      const list = screen.getByRole("heading", { level: 3, name: `${words} ${kinds.length}`, hidden: true }).closest("details")!;
      expect([...list.querySelectorAll("li p:first-child")].map((p) => p.textContent)).toEqual(kinds.map((r) => r.what));
    }
  });
});
