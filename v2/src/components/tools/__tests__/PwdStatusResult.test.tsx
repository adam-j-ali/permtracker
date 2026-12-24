import type { ReactElement } from "react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, within } from "@testing-library/react";

/**
 * Every wage request result ends with the lookup's box: the wage request's email alert, while there's something left
 * to email about, beside "Save it to my road" with the number carried. The road holds a PERM job's wage request
 * (P-100) only, never one for an H-1B job.
 */
const reads = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  dolMiss: null as string | null,
  perms: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/pwdCases", () => ({
  lookupPwdCaseOutcome: vi.fn(async () => ({ row: reads.row, dolMiss: reads.dolMiss })),
  lookupPwdDetermination: vi.fn(async () => null),
}));
vi.mock("@/lib/db/pwdDetail", () => ({ getPwdDetail: vi.fn(async () => null) }));
vi.mock("@/lib/db/pwdLikely", () => ({ getPwdLikely: vi.fn(async () => null) }));
vi.mock("@/lib/db/estimate", () => ({ getPwdEstimatorData: vi.fn(async () => null) }));
vi.mock("@/lib/db/pwdDayQueue", () => ({ getPwdDayData: vi.fn(async () => null), getPwdLine: vi.fn(async () => null) }));
vi.mock("@/lib/db/decidedTimeline", () => ({ getPermsNamingPwd: vi.fn(async () => reads.perms) }));
vi.mock("@/lib/db/caseLinks", () => ({ casesCitingPwd: vi.fn(async () => []) }));
vi.mock("@/lib/db/employerWageRequests", () => ({ getEmployerPermsForWageRequest: vi.fn(async () => null) }));
vi.mock("@/components/tools/EmployerWageRequests", () => ({ EmployerPermCasesForWage: () => null }));
vi.mock("@/components/tools/PwdLikelySection", () => ({ PwdLikelySection: () => null }));
vi.mock("@/components/queue/QueueAlertForm", () => ({ QueueAlertForm: () => null }));

const { PwdLookup } = await import("../PwdStatusResult");

/** The alert forms need an endpoint to render at all. */
const REAL_CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;
beforeAll(() => {
  process.env.NEXT_PUBLIC_CONVEX_URL = "https://test-deployment.convex.cloud";
});
afterAll(() => {
  if (REAL_CONVEX_URL === undefined) delete process.env.NEXT_PUBLIC_CONVEX_URL;
  else process.env.NEXT_PUBLIC_CONVEX_URL = REAL_CONVEX_URL;
});

const row = (over: Record<string, unknown> = {}) => ({
  caseNumber: "P-100-26125-868956",
  filingDate: "2026-05-05",
  status: "IN PROCESS",
  isFinal: false,
  employerName: "Psomagen, Inc.",
  employerSlug: "psomagen-inc",
  jobTitle: "Laboratory Technologist",
  visaType: "PERM",
  submittedDate: null,
  firstSeenAt: "2026-05-06T10:00:00",
  lastCheckedAt: "2026-12-08T10:00:00",
  statusSince: "2026-05-06",
  sinceFirstSeen: true,
  ...over,
});

beforeEach(() => {
  reads.row = null;
  reads.dolMiss = null;
  reads.perms = [];
});

async function renderLookup(caseNumber = "P-100-26125-868956") {
  return render((await PwdLookup({ caseNumber })) as ReactElement);
}

function theBox(container: HTMLElement): HTMLElement {
  const boxes = container.querySelectorAll<HTMLElement>("[data-lookup-follow]");
  expect(boxes).toHaveLength(1);
  return boxes[0]!;
}

describe("the day a wage request was filed", () => {
  it("prints the Eastern day of an evening filing, whatever day the stored row holds", async () => {
    reads.row = row({ caseNumber: "P-100-26125-868956", filingDate: "2026-05-05", submittedDate: "2026-05-05T01:10:00.5Z" });
    const { container } = await renderLookup();
    expect(container.textContent).toContain("It was filed May 4, 2026.");
    expect(container.textContent).not.toContain("May 5, 2026");
  });
});

describe("the box a wage request result ends with", () => {
  it("offers a pending request's email alert beside Save it to my road, at the end of the result", async () => {
    reads.row = row();
    const { container } = await renderLookup();
    const box = theBox(container);
    expect(box.nextElementSibling).toBeNull();
    expect(within(box).getByRole("heading", { name: "Keep up with this wage request" })).toBeInTheDocument();
    // The email alert sits in the answer above, offered once a page: the box offers the road.
    expect(box.querySelector("[data-choice=email]")).toBeNull();
    expect(within(box).getByRole("link", { name: "Save it to my road" })).toHaveAttribute(
      "href",
      "/signup?side=waiting&road=P-100-26125-868956",
    );
  });

  it("offers an issued request the watch for the PERM that may follow it", async () => {
    reads.row = row({ status: "DETERMINATION ISSUED", isFinal: true });
    const { container } = await renderLookup();
    const box = theBox(container);
    // The email alert sits in the answer above, offered once a page: the box offers the road.
    expect(box.querySelector("[data-choice=email]")).toBeNull();
  });

  it("gives an issued request whose PERM is already filed its road alone", async () => {
    reads.row = row({ status: "DETERMINATION ISSUED", isFinal: true });
    reads.perms = [{ caseNumber: "G-100-26200-111111", status: "CERTIFIED", receivedDate: "2026-07-01", decisionDate: null }];
    const { container } = await renderLookup();
    const box = theBox(container);
    expect(box.querySelector("[data-choice=email]")).toBeNull();
    expect(within(box).getByRole("link", { name: "Save it to my road" })).toHaveAttribute(
      "href",
      "/signup?side=waiting&road=P-100-26125-868956",
    );
  });

  it("ends a number DOL holds nothing under with the box, and a lookup DOL didn't answer too", async () => {
    const missing = await renderLookup();
    expect(within(theBox(missing.container)).getByRole("link", { name: "Save it to my road" })).toBeInTheDocument();
    missing.unmount();
    reads.dolMiss = "unavailable";
    const gap = await renderLookup();
    const box = theBox(gap.container);
    // The email alert sits in the answer above, offered once a page: the box offers the road.
    expect(box.querySelector("[data-choice=email]")).toBeNull();
    expect(within(box).getByRole("link", { name: "Save it to my road" })).toBeInTheDocument();
  });

  it("never offers an H-1B job's wage request a place on a green card road, so it ends on its answer's alert", async () => {
    reads.row = row({ caseNumber: "P-200-26125-868956", visaType: "H-1B" });
    const { container } = await renderLookup("P-200-26125-868956");
    expect(container.querySelector("[data-lookup-follow]")).toBeNull();
    expect(container.querySelector("#watch")).not.toBeNull();
  });
});
