// @vitest-environment jsdom
/**
 * The five days decided after a filing is in (convex/lib/laterDecisions.ts) on the firm's timeline page and calendar:
 * each drawn once, by the case page's own words, on the kinds of case that can have it, with a filter for each.
 */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { LATER_DECISION_FIELDS, LATER_DECISION_LABELS } from "@convex/lib/laterDecisions";
import { ownDatesOf } from "@convex/lib/ownDates";
import { TimelineGrid, type TimelineCaseData } from "@/components/timeline/TimelineGrid";
import { caseToCalendarEvents } from "@/lib/calendar/event-mapper";
import { LATER_DECISION_EVENTS } from "@/lib/calendar/types";
import { renderWithProviders } from "../../../../test-utils/render-utils";
import { CalendarFilters } from "../CalendarFilters";

vi.mock("convex/react", async (original) => ({
  ...(await original<object>()),
  useMutation: () => Object.assign(vi.fn(), { withOptimisticUpdate: () => vi.fn() }),
}));
vi.mock("@convex/lib/laterDecisions", async (original) => ({ ...(await original<object>()), LATER_DECISIONS_OPEN: true }));

const DAY = "2026-12-01";
const row = { _id: "c1", id: "c1", employerName: "Acme", positionTitle: "Engineer", caseStatus: "i485", progressStatus: "working", rfiEntries: [], rfeEntries: [] };
const all = Object.fromEntries(LATER_DECISION_FIELDS.map((f) => [f, DAY]));
const KINDS: [string, object, string[]][] = [
  ["an employer's green card", {}, ["petitionRevoked i140", "eadDenied i485", "apDenied i485", "balcaDecided eta9089"]],
  ["an EB-1A", { ebCategory: "EB-1A" }, ["petitionRevoked i140", "eadDenied i485", "apDenied i485"]],
  ["a family petition", { caseBasis: "family" }, ["petitionRevoked i130", "eadDenied i485", "apDenied i485"]],
  ["an O-1", { caseBasis: "o1" }, ["petitionRevoked i485"]],
  ["a TPS case", { caseBasis: "tps" }, ["eadDenied i485"]],
  ["an H-1B", { caseType: "h1b" }, ["petitionRevoked workVisa"]],
  ["an H-2B", { caseType: "h2b" }, ["petitionRevoked workVisa", "h2PetitionDenied workVisa"]],
];

describe("the calendar", () => {
  it.each(KINDS)("draws on %s each day its kind can have, once, as a day that happened", (_, kind, expected) => {
    const c = { ...row, ...kind, ...all };
    const own = ownDatesOf(c as never, "2026-12-24")?.filter((d) => d.field);
    const events = caseToCalendarEvents({ ...c, ...(own ? { ownDates: own } : {}) } as never).filter((e) => e.start.getDate() === 1 && e.start.getMonth() === 11);
    expect(events.map((e) => `${e.deadlineType} ${e.stage}`)).toEqual(expected);
    const labels = Object.fromEntries(LATER_DECISION_FIELDS.map((f) => [LATER_DECISION_EVENTS[f], LATER_DECISION_LABELS[f]]));
    for (const e of events) expect([e.title, e.urgency]).toEqual([`${labels[e.deadlineType]}: Acme`, "done"]);
  });

  it("has a filter for each, named as the case page names the day", async () => {
    renderWithProviders(
      <CalendarFilters allCases={[]} hiddenCases={[]} hiddenDeadlineTypes={[]} showCompleted={false} onShowCompletedChange={vi.fn()} showClosed={false} onShowClosedChange={vi.fn()} hasWorkVisa />,
    );
    await userEvent.setup().click(screen.getByTestId("toggle-filters-btn"));
    for (const f of LATER_DECISION_FIELDS) {
      expect(screen.getByTestId(`filter-checkbox-${LATER_DECISION_EVENTS[f]}`)).toHaveAttribute("aria-label", `Show: ${LATER_DECISION_LABELS[f]}`);
    }
  });
});

describe("the timeline page", () => {
  it.each([
    ["an employer's green card", {}, ["petitionRevokedDate", "eadDenialDate", "apDenialDate", "eta9089BalcaDecisionDate"]],
    ["an H-2B", { caseType: "h2b" }, ["petitionRevokedDate", "h2PetitionDenialDate"]],
  ] as const)("marks each day on %s's row", (_, kind, fields) => {
    const c = { ...row, ...kind, ...all };
    const own = ownDatesOf(c as never, "2026-12-24");
    renderWithProviders(<TimelineGrid cases={[{ ...c, ...(own ? { ownDates: own } : {}) } as unknown as TimelineCaseData]} timeRange={6} start={new Date(2026, 9, 1)} />);
    const said = screen.getAllByLabelText(/Dec 1, 2026|12\/01\/2026|December 1, 2026/).map((m) => m.getAttribute("aria-label")).join("; ");
    expect(LATER_DECISION_FIELDS.filter((f) => said.includes(`${LATER_DECISION_LABELS[f]}:`))).toEqual(LATER_DECISION_FIELDS.filter((f) => (fields as readonly string[]).includes(f)));
  });
});
