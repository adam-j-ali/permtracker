// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

/**
 * The calendar with nothing on it still shows its heading and its filter row,
 * and every empty state has a way out. Before, hiding the last visible case
 * (a switch in the filters) or closing every case left a page with a
 * message and no control: the filters that undo either weren't rendered.
 */
const state = vi.hoisted(() => ({
  cases: [] as Record<string, unknown>[],
  /** The cases a firm shares with the account. */
  shared: [] as Record<string, unknown>[],
  /** What asking for every case answers, when it isn't the same. */
  every: null as Record<string, unknown>[] | null,
  preferences: { hiddenCases: [] as string[], hiddenDeadlineTypes: [] as string[], showCompleted: false, showClosed: false },
  eventArgs: [] as { showCompleted: boolean; showClosed: boolean }[],
  save: vi.fn(),
  push: vi.fn(),
}));

// One list, so the memo that reads it holds still between renders.
const NO_ASKS: never[] = [];

vi.mock("convex/react", () => ({
  useQuery: (ref: string, args?: { showCompleted: boolean; showClosed: boolean } | "skip") => {
    if (args === "skip") return undefined;
    if (ref === "calendar:getCalendarEvents") {
      if (args) state.eventArgs.push(args);
      if (args?.showCompleted && args.showClosed && state.every) return state.every;
      return state.cases;
    }
    if (ref === "calendar:getCalendarPreferences") return state.preferences;
    if (ref === "clientCaseLinks:sharedDates") return state.shared;
    if (ref === "clientAsks:mine") return NO_ASKS;
    return { googleCalendarConnected: true };
  },
  useMutation: () => ({ withOptimisticUpdate: () => state.save }),
}));
vi.mock("@convex/_generated/api", () => ({
  api: {
    calendar: {
      getCalendarEvents: "calendar:getCalendarEvents",
      getCalendarPreferences: "calendar:getCalendarPreferences",
      updateCalendarPreferences: "calendar:updateCalendarPreferences",
    },
    users: { currentUserProfile: "users:currentUserProfile" },
    clientCaseLinks: { sharedDates: "clientCaseLinks:sharedDates" },
    clientAsks: { mine: "clientAsks:mine" },
  },
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/calendar", useRouter: () => ({ push: state.push }) }));
vi.mock("@/app/calendar.css", () => ({}));
vi.mock("@/components/calendar", () => ({
  CalendarView: ({ events }: { events: unknown[] }) => <div data-testid="calendar-view">{events.length} events</div>,
  CalendarFilters: () => <div data-testid="calendar-filters">filters</div>,
}));
vi.mock("@/components/cases/CaseCapNotice", () => ({ CaseCapNotice: () => null }));
vi.mock("@/lib/errors", () => ({ handleOperationError: vi.fn() }));

import { CalendarPageClient } from "../CalendarPageClient";

const openCase = {
  id: "case-1",
  employerName: "Acme Corp",
  beneficiaryIdentifier: "A. Person",
  positionTitle: "Engineer",
  caseStatus: "pwd",
  progressStatus: "working",
  pwdExpirationDate: "2027-06-30",
};

beforeEach(() => {
  vi.clearAllMocks();
  state.cases = [];
  state.shared = [];
  state.every = null;
  state.preferences = { hiddenCases: [], hiddenDeadlineTypes: [], showCompleted: false, showClosed: false };
  state.eventArgs = [];
  state.save.mockResolvedValue(null);
});

describe("a case a firm shares with a case manager", () => {
  it("is on their calendar beside their own, and is enough of a calendar on its own", () => {
    state.shared = [
      { linkId: "l1", title: "Harbor Analytics", sharedBy: "Dana Lee", acceptedAt: 1, case: { employerName: "Harbor Analytics", positionTitle: "Data Engineer", caseStatus: "pwd", progressStatus: "working", pwdExpirationDate: "2027-05-31", rfiEntries: [], rfeEntries: [], additionalRecruitmentMethods: [] } },
    ];
    render(<CalendarPageClient />);
    expect(screen.getByTestId("calendar-view")).toHaveTextContent(/^[1-9]\d* events$/);
    expect(screen.queryByText("No cases yet")).toBeNull();
    expect(screen.getByText(/across 1 case$/)).toBeInTheDocument();
  });
});

describe("the calendar with nothing on it", () => {
  it("keeps the filters and offers 'Show everything' when the person's own filters hide it all", () => {
    state.cases = [openCase];
    state.preferences = { ...state.preferences, hiddenCases: ["case-1"] };
    render(<CalendarPageClient />);

    expect(screen.getByTestId("calendar-filters")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Everything is hidden" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show everything" }));
    expect(state.save).toHaveBeenCalledWith({ hiddenCases: [], hiddenDeadlineTypes: [] });
  });

  it("keeps the filters and offers closed and completed cases when no open case answers", () => {
    state.every = [{ ...openCase, caseStatus: "closed" }];
    const { rerender } = render(<CalendarPageClient />);

    expect(screen.getByTestId("calendar-filters")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No open deadlines" })).toBeInTheDocument();
    // A short label: the longer one ran past the box on a 320px phone, and the line above it says which cases.
    fireEvent.click(screen.getByRole("button", { name: "Show all cases" }));
    // The choice is saved in the account, so it's still there after a reload.
    expect(state.save).toHaveBeenCalledWith({ showCompleted: true, showClosed: true });
    state.preferences = { ...state.preferences, showCompleted: true, showClosed: true };
    state.every = null;
    rerender(<CalendarPageClient />);
    expect(state.eventArgs.at(-1)).toEqual({ showCompleted: true, showClosed: true });

    // Still nothing with every case asked for: the account has none.
    expect(screen.getByRole("heading", { name: "No cases yet" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add your first case/ }));
    expect(state.push).toHaveBeenCalledWith("/cases/new");
  });

  it("tells an account with no case at all to add one, never that its closed cases are left out", () => {
    render(<CalendarPageClient />);
    expect(screen.getByRole("heading", { name: "No cases yet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show all cases" })).toBeNull();
    expect(screen.queryByText(/0 deadlines/)).toBeNull();
  });

  it("says so when the cases simply have no dates", () => {
    state.cases = [{ ...openCase, pwdExpirationDate: undefined }];
    render(<CalendarPageClient />);

    expect(screen.getByTestId("calendar-filters")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No dates yet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show everything" })).toBeNull();
  });
});

describe("the calendar with deadlines", () => {
  it("draws the calendar under the same heading and filters", () => {
    state.cases = [openCase];
    render(<CalendarPageClient />);

    expect(screen.getByTestId("calendar-filters")).toBeInTheDocument();
    expect(screen.getByTestId("calendar-view")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /hidden|No / })).toBeNull();
  });
});
