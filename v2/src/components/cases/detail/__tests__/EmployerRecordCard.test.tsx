import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";

import { EmployerRecordCard } from "../EmployerRecordCard";

/**
 * The employer's own record on an H-1B or H-2 case page, from /api/case-employer: its H-1B LCAs by year, or its
 * seasonal line, with a link to its public employer page. Nothing when the employer has no page by the case's name.
 */

const LCA = {
  name: "ACME ROBOTICS INC",
  slug: "acme-robotics",
  lca: {
    fromFy: 2020,
    toFy: 2026,
    certified: 460,
    denied: 5,
    withdrawn: 12,
    certifiedShare: 0.989,
    recent: [
      { fy: 2026, certified: 10, denied: 0, withdrawn: 0 },
      { fy: 2025, certified: 1100, denied: 1, withdrawn: 2 },
    ],
  },
};

const answer = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("the employer's record on an H-1B or H-2 case", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows an H-1B case's employer LCAs, the share certified and the newest years, and links its page", async () => {
    const fetch = answer({ ok: true, employer: LCA });
    vi.stubGlobal("fetch", fetch);
    render(<EmployerRecordCard caseId="c1" kind="h1b" />);
    const card = await screen.findByRole("region", { name: "The employer in DOL's files" });
    expect(String(fetch.mock.calls[0]![0])).toBe("/api/case-employer?case=c1");
    // 460 + 5 + 12 = 477 LCAs; 0.989 to one place is 98.9%.
    expect(card).toHaveTextContent("477 H-1B LCAs from FY2020 to FY2026, 98.9% of those DOL decided certified.");
    const rows = within(card).getAllByRole("row").map((r) => r.textContent?.trim());
    expect(rows).toEqual(["Fiscal year Certified Denied Withdrawn", "FY2026 10 0 0", "FY2025 1,100 1 2"]);
    expect(within(card).getByRole("link", { name: "ACME ROBOTICS INC on PERM Tracker" })).toHaveAttribute("href", "/perm-employers/acme-robotics");
  });

  it("leaves out the share when too few were decided", async () => {
    vi.stubGlobal("fetch", answer({ ok: true, employer: { ...LCA, lca: { ...LCA.lca, certifiedShare: null } } }));
    render(<EmployerRecordCard caseId="c1" kind="h1b" />);
    expect(await screen.findByRole("region", { name: "The employer in DOL's files" })).toHaveTextContent(
      "477 H-1B LCAs from FY2020 to FY2026.",
    );
  });

  it("shows an H-2 case's employer seasonal line", async () => {
    vi.stubGlobal(
      "fetch",
      answer({ ok: true, employer: { name: "GREEN FARMS LLC", slug: "green-farms", seasonal: { applications: 12, pending: 2, workersCertified: 340, medianHourlyWage: 18.5 } } }),
    );
    render(<EmployerRecordCard caseId="c2" kind="h2a" />);
    const card = await screen.findByRole("region", { name: "The employer in DOL's files" });
    expect(within(card).getByText("Applications DOL published").nextElementSibling).toHaveTextContent("12");
    expect(within(card).getByText("Still open at DOL").nextElementSibling).toHaveTextContent("2");
    expect(within(card).getByText("Workers certified").nextElementSibling).toHaveTextContent("340");
    expect(within(card).getByText("Median wage offered").nextElementSibling).toHaveTextContent("$18.50 an hour");
    expect(within(card).getByRole("link", { name: "GREEN FARMS LLC on PERM Tracker" })).toHaveAttribute("href", "/perm-employers/green-farms");
  });

  it("says plainly when the employer's page holds none of the case's kind", async () => {
    vi.stubGlobal("fetch", answer({ ok: true, employer: { name: "ACME ROBOTICS INC", slug: "acme-robotics" } }));
    render(<EmployerRecordCard caseId="c1" kind="h1b" />);
    expect(await screen.findByRole("region", { name: "The employer in DOL's files" })).toHaveTextContent(
      "DOL's files hold no H-1B LCAs under this name.",
    );
  });

  it("shows nothing when the employer has no page by the case's name", async () => {
    vi.stubGlobal("fetch", answer({ ok: true, employer: null }));
    const { container } = render(<EmployerRecordCard caseId="c1" kind="h1b" />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("says a failed read failed, never no record", async () => {
    vi.stubGlobal("fetch", answer({ ok: false, message: "The employer's records couldn't be read just now." }, 503));
    render(<EmployerRecordCard caseId="c1" kind="h1b" />);
    expect(await screen.findByRole("region", { name: "The employer in DOL's files" })).toHaveTextContent(
      "The employer's records couldn't be read just now.",
    );
  });
});
