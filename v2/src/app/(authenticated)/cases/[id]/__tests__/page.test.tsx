// @vitest-environment jsdom
/**
 * Case Detail Page Tests
 *
 * Tests for the case detail page component with tabbed manila folder layout,
 * quick actions, and timeline visualization.
 *
 * Requirements:
 * 1. Renders loading state initially (skeleton)
 * 2. Renders case details when data loads
 * 3. Shows tab bar with 6 tabs (Overview, Recruitment, ETA 9089, I-140, Documents, Notes)
 * 4. Quick actions dropdown opens on click
 * 5. Edit navigates to edit page
 * 6. Delete shows confirmation dialog
 * 7. Delete calls mutation on confirm
 * 8. Close case sets status to closed
 * 9. Reopen changes status appropriately
 * 10. Back button navigates to /cases
 * 11. Shows not found state when case is null
 * 12. Tab switching renders correct tab panel
 */

import { Suspense } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import { renderWithProviders } from "../../../../../../test-utils/render-utils";

// MOCK SETUP

// Mock router
const mockPush = vi.fn();
const mockBack = vi.fn();
const mockReplace = vi.fn();
// The address's query, settable per test (the open tab lives in ?tab=).
let mockSearch = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    forward: vi.fn(),
    refresh: vi.fn(),
    replace: mockReplace,
    prefetch: vi.fn(),
  }),
  usePathname: () => "/cases/test-case-id",
  useSearchParams: () => mockSearch,
  useParams: () => ({ id: "test-case-id" }),
}));

// Mock Convex hooks
const mockCaseData = vi.fn();
const mockUserProfile = vi.fn();
const mockRemove = vi.fn();
const mockUpdate = vi.fn();
const mockReopenCase = vi.fn();
const mockToggleFavorite = vi.fn();
const mockToggleCalendarSync = vi.fn();
const mockAddToTimeline = vi.fn();
const mockRemoveFromTimeline = vi.fn();
const mockClearJobDescription = vi.fn();

// Counter to track query calls
let queryCallIndex = 0;

// Track mutation position in each render cycle
let mutationPositionInRender = 0;

const mockGreenCardForPerson = vi.fn();

vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useQuery: (ref: Parameters<typeof getFunctionName>[0]) => {
      // An H-1B case's AC21 card asks for the same person's green card case, outside the order below.
      if (getFunctionName(ref) === "cases:greenCardForPerson") return mockGreenCardForPerson();
      // The family card on an H-1B case (HouseholdCard) reads its own household: still loading here.
      if (getFunctionName(ref) === "households:forCase") return undefined;
      // What was saved from a pasted USCIS account (SavedAccountSection), outside the order below too: nothing saved here.
      if (getFunctionName(ref) === "uscisAccountReads:updatesMine") return undefined;
      // Queries are called in this order per render:
      // 1. case data (CaseDetailPageClient)
      // 2. user profile (CaseDetail)
      // (The timeline's settings were a third until Nov 20 2026: the menu reads the case's own switch now.)
      const idx = queryCallIndex++;
      const position = idx % 2;
      if (position === 0) {
        // Case data query - reset mutation position for new render
        mutationPositionInRender = 0;
        return mockCaseData();
      }
      // User profile query
      return mockUserProfile();
    },
    useMutation: () => {
      // Return mutations in order they are called in component:
      // 1. removeMutation (api.cases.remove)
      // 2. updateMutation (api.cases.update)
      // 3. reopenCaseMutation (api.cases.reopenCase)
      // 4. toggleFavoriteMutation (api.cases.toggleFavorite)
      // 5. toggleCalendarSyncMutation (api.cases.toggleCalendarSync)
      // 6. addToTimelineMutation
      // 7. removeFromTimelineMutation
      // 8. clearJobDescriptionMutation
      const position = mutationPositionInRender++;
      const cacheKey = position % 8;

      switch (cacheKey) {
        case 0: return mockRemove;
        case 1: return mockUpdate;
        case 2: return mockReopenCase;
        case 3: return mockToggleFavorite;
        case 4: return mockToggleCalendarSync;
        case 5: return mockAddToTimeline;
        case 6: return mockRemoveFromTimeline;
        case 7: return mockClearJobDescription;
        default: return vi.fn();
      }
    },
  };
});

// The delete message has its own useMutation call
const sayDeleted = vi.fn();
vi.mock("@/hooks/useCaseDeletedToast", () => ({ useCaseDeletedToast: () => sayDeleted }));

// Mock job description templates hook (has its own useQuery/useMutation calls)
vi.mock("@/hooks/useJobDescriptionTemplates", () => ({
  useJobDescriptionTemplates: () => ({
    templates: [],
    loadTemplate: vi.fn(),
    hardDeleteTemplate: vi.fn(),
    updateTemplate: vi.fn(),
    saveAsNewTemplate: vi.fn(),
  }),
}));

// Mock tab content components to simplify testing
vi.mock("@/components/cases/detail/OverviewTab", () => ({
  OverviewTab: ({ caseData, isOnTimeline, onToggleTimeline }: any) => (
    <div data-testid="overview-tab">
      <div data-testid="inline-timeline">Timeline for {caseData?.employerName}</div>
      <div data-testid="pwd-section">PWD Section</div>
      <div data-testid="next-up-section">Next Up</div>
      <button onClick={onToggleTimeline}>
        {isOnTimeline ? "Remove from Timeline" : "Add to Timeline"}
      </button>
    </div>
  ),
}));

vi.mock("@/components/cases/detail/RecruitmentTab", () => ({
  RecruitmentTab: (_props: any) => (
    <div data-testid="recruitment-tab">
      <div data-testid="recruitment-section">Recruitment Section</div>
      <div data-testid="recruitment-results-section">Recruitment Results</div>
    </div>
  ),
}));

vi.mock("@/components/cases/detail/ETA9089Tab", () => ({
  ETA9089Tab: (_props: any) => (
    <div data-testid="eta9089-tab">
      <div data-testid="eta9089-section">ETA 9089 Section</div>
    </div>
  ),
}));

vi.mock("@/components/cases/detail/I140Tab", () => ({
  I140Tab: (_props: any) => (
    <div data-testid="i140-tab">
      <div data-testid="i140-section">I-140 Section</div>
    </div>
  ),
}));

vi.mock("@/components/cases/detail/DocumentsTab", () => ({
  DocumentsTab: ({ documents }: any) => (
    <div data-testid="documents-tab">Documents Tab ({documents?.length || 0} docs)</div>
  ),
}));

// The stand-in keeps the page's save handler, so a test can call it as the real tab does.
let notesSave: ((notes: unknown[]) => void | Promise<void>) | undefined;
vi.mock("@/components/cases/detail/NotesTab", () => ({
  NotesTab: ({ notes, onUpdateNotes }: any) => {
    notesSave = onUpdateNotes;
    return <div data-testid="notes-tab">Notes Tab ({notes?.length || 0} notes)</div>;
  },
}));

// Mock status badges
vi.mock("@/components/status/case-stage-badge", () => ({
  CaseStageBadge: ({ stage }: any) => (
    <span data-testid="case-stage-badge">{stage}</span>
  ),
}));

vi.mock("@/components/status/progress-status-badge", () => ({
  ProgressStatusBadge: ({ status, waitingDaysLeft }: any) => (
    <span data-testid="progress-status-badge">
      {status}
      {waitingDaysLeft !== undefined ? ` ${waitingDaysLeft} left` : ""}
    </span>
  ),
}));

// The hint itself is tested in ClosureHint.test.tsx; here, only whether the page shows it.
vi.mock("@/components/cases/detail/ClosureHint", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/cases/detail/ClosureHint")>()),
  ClosureHint: ({ reason }: { reason: string }) => <div data-testid="closure-hint">{reason}</div>,
}));

vi.mock("@/components/cases/detail/next-up-section.utils", () => ({
  getStageIndex: (status: string) => {
    const stages: Record<string, number> = { pwd: 0, recruitment: 1, eta9089: 2, i140: 3 };
    return stages[status] || 0;
  },
}));

// IMPORT AFTER MOCKS

import CaseDetailPage from "../page";
import { readerToday } from "@/lib/readerToday";

// TEST FIXTURES

/**
 * Factory for creating mock case data.
 */
function createMockCaseData(overrides?: Partial<any>): any {
  return {
    _id: "test-case-id",
    employerName: "Acme Corp",
    positionTitle: "Software Engineer",
    beneficiaryIdentifier: "John Doe",
    caseStatus: "pwd",
    progressStatus: "working",
    isProfessionalOccupation: false,
    calendarSyncEnabled: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    rfiEntries: [],
    rfeEntries: [],
    documents: [],
    notes: [],
    ...overrides,
  };
}

/**
 * Helper to render with Suspense boundary and wait for content.
 */
async function renderPageAndWait(caseId: string) {
  const params = Promise.resolve({ id: caseId });

  let rendered: ReturnType<typeof renderWithProviders>;

  await act(async () => {
    rendered = renderWithProviders(
      <Suspense fallback={<div data-testid="suspense-fallback">Loading...</div>}>
        <CaseDetailPage params={params} />
      </Suspense>
    );
  });

  // Wait for the suspense to resolve
  await waitFor(() => {
    expect(screen.queryByTestId("suspense-fallback")).not.toBeInTheDocument();
  }, { timeout: 3000 });

  return rendered!;
}

function resetMocks() {
  vi.clearAllMocks();
  mockSearch = new URLSearchParams();
  queryCallIndex = 0;
  mutationPositionInRender = 0;
  mockRemove.mockReset();
  mockUpdate.mockReset();
  mockReopenCase.mockReset();
  mockToggleFavorite.mockReset();
  mockToggleCalendarSync.mockReset();
  mockAddToTimeline.mockReset();
  mockRemoveFromTimeline.mockReset();
  mockClearJobDescription.mockReset();
  mockUserProfile.mockReturnValue(null);
  mockGreenCardForPerson.mockReturnValue(null);
}

// LOADING STATE TESTS

describe("CaseDetailPage - Loading State", () => {
  beforeEach(resetMocks);

  it("renders skeleton when data is loading (useQuery returns undefined)", async () => {
    // useQuery returns undefined while loading
    mockCaseData.mockReturnValue(undefined);

    const params = Promise.resolve({ id: "test-id" });

    await act(async () => {
      renderWithProviders(
        <Suspense fallback={<div>Loading...</div>}>
          <CaseDetailPage params={params} />
        </Suspense>
      );
    });

    // Wait for suspense to resolve, then check for skeleton
    await waitFor(() => {
      // The skeleton component should be shown when useQuery returns undefined
      const skeletons = document.querySelectorAll('[class*="skeleton"]');
      expect(skeletons.length).toBeGreaterThan(0);
    }, { timeout: 3000 });
  });
});

// NOT FOUND STATE TESTS

describe("CaseDetailPage - Not Found State", () => {
  beforeEach(resetMocks);

  it("shows not found state when case is null", async () => {
    mockCaseData.mockReturnValue(null);

    await renderPageAndWait("nonexistent-id");

    expect(screen.getByText("Case not found")).toBeInTheDocument();
  });

  it("shows descriptive message in not found state", async () => {
    mockCaseData.mockReturnValue(null);

    await renderPageAndWait("nonexistent-id");

    expect(
      screen.getByText(/doesn't exist or has been deleted/i)
    ).toBeInTheDocument();
  });

  it("shows back to cases button in not found state", async () => {
    mockCaseData.mockReturnValue(null);

    await renderPageAndWait("nonexistent-id");

    const backButton = screen.getByRole("button", { name: /back to cases/i });
    expect(backButton).toBeInTheDocument();
  });

  it("back button navigates to /cases from not found state", async () => {
    mockCaseData.mockReturnValue(null);

    const { user } = await renderPageAndWait("nonexistent-id");

    const backButton = screen.getByRole("button", { name: /back to cases/i });
    await user.click(backButton);

    expect(mockPush).toHaveBeenCalledWith("/cases");
  });
});

// CASE DETAILS RENDERING TESTS

describe("CaseDetailPage - Case Details Rendering", () => {
  beforeEach(resetMocks);

  it("renders case employer name in header", async () => {
    const mockCase = createMockCaseData({ employerName: "Tech Innovations" });
    mockCaseData.mockReturnValue(mockCase);

    await renderPageAndWait("test-id");

    expect(screen.getByRole("heading", { level: 1, name: "Tech Innovations" })).toBeInTheDocument();
  });

  it("renders position title below employer name", async () => {
    const mockCase = createMockCaseData({ positionTitle: "Senior Developer" });
    mockCaseData.mockReturnValue(mockCase);

    await renderPageAndWait("test-id");

    expect(screen.getByText(/^Senior Developer/)).toBeInTheDocument();
  });

  it("shows case status badge", async () => {
    const mockCase = createMockCaseData({ caseStatus: "recruitment" });
    mockCaseData.mockReturnValue(mockCase);

    await renderPageAndWait("test-id");

    expect(screen.getByTestId("case-stage-badge")).toHaveTextContent("recruitment");
  });

  it("shows progress status badge", async () => {
    const mockCase = createMockCaseData({ progressStatus: "filed" });
    mockCaseData.mockReturnValue(mockCase);

    await renderPageAndWait("test-id");

    expect(screen.getByTestId("progress-status-badge")).toHaveTextContent("filed");
  });

  // Auto-close is off unless the person turns it on (owner, Dec 1 2026): the case says it can be closed instead.
  it("says a case whose wage determination expired can be closed, only while auto-close is off", async () => {
    const day = (n: number) => readerToday(new Date(Date.now() + n * 86_400_000));
    mockCaseData.mockReturnValue(createMockCaseData({ caseStatus: "pwd", pwdExpirationDate: day(-10) }));

    mockUserProfile.mockReturnValue({ autoDeadlineEnforcementEnabled: false });
    const off = await renderPageAndWait("test-id");
    expect(screen.getByTestId("closure-hint")).toHaveTextContent(/^PWD expired on/);
    off.unmount();

    mockUserProfile.mockReturnValue({ autoDeadlineEnforcementEnabled: true });
    await renderPageAndWait("test-id");
    expect(screen.queryByTestId("closure-hint")).not.toBeInTheDocument();
  });

  it("shows no closure hint while the determination is valid", async () => {
    const day = (n: number) => readerToday(new Date(Date.now() + n * 86_400_000));
    mockCaseData.mockReturnValue(createMockCaseData({ caseStatus: "pwd", pwdExpirationDate: day(40) }));
    mockUserProfile.mockReturnValue({ autoDeadlineEnforcementEnabled: false });
    await renderPageAndWait("test-id");
    expect(screen.queryByTestId("closure-hint")).not.toBeInTheDocument();
  });

  it("shows the waiting period and its days left after recruitment, never Filed", async () => {
    // Every step done, the last one ten days ago: filing opens in 20 days.
    const day = (n: number) => readerToday(new Date(Date.now() + n * 86_400_000));
    const mockCase = createMockCaseData({
      caseStatus: "recruitment",
      progressStatus: "filed",
      pwdDeterminationDate: day(-90),
      jobOrderStartDate: day(-60),
      jobOrderEndDate: day(-10),
      sundayAdFirstDate: day(-55),
      sundayAdSecondDate: day(-48),
      noticeOfFilingStartDate: day(-60),
      noticeOfFilingEndDate: day(-45),
    });
    mockCaseData.mockReturnValue(mockCase);

    await renderPageAndWait("test-id");

    expect(screen.getByTestId("progress-status-badge")).toHaveTextContent("waiting_period 20 left");
  });

  it("shows Professional badge when isProfessionalOccupation is true", async () => {
    const mockCase = createMockCaseData({ isProfessionalOccupation: true });
    mockCaseData.mockReturnValue(mockCase);

    await renderPageAndWait("test-id");

    expect(screen.getByText("Professional")).toBeInTheDocument();
  });

  it("renders overview tab by default with all sections", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    await renderPageAndWait("test-id");

    expect(screen.getByTestId("overview-tab")).toBeInTheDocument();
    expect(screen.getByTestId("inline-timeline")).toBeInTheDocument();
    expect(screen.getByTestId("pwd-section")).toBeInTheDocument();
  });
});

// TAB NAVIGATION TESTS

describe("CaseDetailPage - Tab Navigation", () => {
  beforeEach(resetMocks);

  it("shows tab bar with 7 tabs, the green card after the I-140", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    await renderPageAndWait("test-id");

    const tablist = screen.getByRole("tablist");
    expect(tablist).toBeInTheDocument();

    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs).toHaveLength(7);
    expect(tabs[4]).toHaveTextContent("Green card");
  });

  it("overview tab is active by default", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    await renderPageAndWait("test-id");

    const overviewTab = screen.getByRole("tab", { name: /overview/i });
    expect(overviewTab).toHaveAttribute("aria-selected", "true");
  });

  it("switches to recruitment tab on click", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const recruitmentTab = screen.getByRole("tab", { name: /recruitment/i });
    await user.click(recruitmentTab);

    expect(screen.getByTestId("recruitment-tab")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-tab")).not.toBeInTheDocument();
  });

  it("switches to ETA 9089 tab on click", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const eta9089Tab = screen.getByRole("tab", { name: /eta 9089/i });
    await user.click(eta9089Tab);

    expect(screen.getByTestId("eta9089-tab")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-tab")).not.toBeInTheDocument();
  });

  it("switches to I-140 tab on click", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const i140Tab = screen.getByRole("tab", { name: /i-140/i });
    await user.click(i140Tab);

    expect(screen.getByTestId("i140-tab")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-tab")).not.toBeInTheDocument();
  });

  it("switches to documents tab on click", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const documentsTab = screen.getByRole("tab", { name: /documents/i });
    await user.click(documentsTab);

    expect(screen.getByTestId("documents-tab")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-tab")).not.toBeInTheDocument();
  });

  it("switches to notes tab on click", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const notesTab = screen.getByRole("tab", { name: /notes/i });
    await user.click(notesTab);

    expect(screen.getByTestId("notes-tab")).toBeInTheDocument();
    expect(screen.queryByTestId("overview-tab")).not.toBeInTheDocument();
  });

  // The notes tab clears its box only after the save resolves, so a failed
  // save has to reject here or the words typed are lost.
  it("a note's failed save rejects, so the notes tab keeps the words", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { user } = await renderPageAndWait("test-id");
    await user.click(screen.getByRole("tab", { name: /notes/i }));

    mockUpdate.mockRejectedValue(new Error("offline"));
    await expect(Promise.resolve(notesSave?.([{ id: "n1", content: "Call the employer", createdAt: 1, status: "pending" }]))).rejects.toThrow("offline");
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ notes: expect.any(Array) }));

    mockUpdate.mockResolvedValue(undefined);
    await expect(Promise.resolve(notesSave?.([]))).resolves.toBeUndefined();
    quiet.mockRestore();
  });
});

// SECTION HEADER TESTS

describe("CaseDetailPage - Section Headers", () => {
  beforeEach(resetMocks);

  it("renders created date in footer", async () => {
    const mockCase = createMockCaseData({
      createdAt: new Date("2024-01-15").getTime(),
    });
    mockCaseData.mockReturnValue(mockCase);

    await renderPageAndWait("test-id");

    expect(screen.getByText(/^Created /)).toBeInTheDocument();
  });

  it("renders last updated date in footer", async () => {
    const mockCase = createMockCaseData({
      updatedAt: new Date("2024-03-20").getTime(),
    });
    mockCaseData.mockReturnValue(mockCase);

    await renderPageAndWait("test-id");

    expect(screen.getByText(/, Updated /)).toBeInTheDocument();
  });
});

// QUICK ACTIONS DROPDOWN TESTS

describe("CaseDetailPage - Quick Actions Dropdown", () => {
  beforeEach(resetMocks);

  it("shows actions button", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    expect(actionsButton).toBeInTheDocument();
  });

  it("opens dropdown menu on click", { timeout: 30000 }, async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    // Dropdown should be open with menu items (Close + Delete)
    expect(await screen.findByRole("menuitem", { name: /close case/i })).toBeInTheDocument();
  });

  it("shows Delete Case option in dropdown", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    expect(await screen.findByRole("menuitem", { name: /delete case/i })).toBeInTheDocument();
  });

  it("shows Close case option when case is not closed", async () => {
    mockCaseData.mockReturnValue(createMockCaseData({ caseStatus: "pwd" }));

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    expect(await screen.findByRole("menuitem", { name: /close case/i })).toBeInTheDocument();
  });

  it("shows Reopen Case option when case is closed", async () => {
    mockCaseData.mockReturnValue(createMockCaseData({ caseStatus: "closed" }));

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    expect(await screen.findByRole("menuitem", { name: /reopen case/i })).toBeInTheDocument();
  });

  it("shows delete option in dropdown", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const deleteOption = await screen.findByRole("menuitem", { name: /delete case/i });
    expect(deleteOption).toBeInTheDocument();
  });
});

// NAVIGATION TESTS

describe("CaseDetailPage - Navigation", () => {
  beforeEach(resetMocks);

  it("the breadcrumb links back to the cases", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    await renderPageAndWait("test-id");

    expect(screen.getByRole("link", { name: "Cases" })).toHaveAttribute("href", "/cases");
  });

  it("Edit case is a link to the edit page", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    await renderPageAndWait("test-id");

    expect(screen.getByRole("link", { name: /edit case/i })).toHaveAttribute("href", "/cases/test-id/edit");
  });
});

// DELETE CONFIRMATION TESTS

describe("CaseDetailPage - Delete Confirmation", () => {
  beforeEach(() => {
    resetMocks();
    mockRemove.mockResolvedValue(undefined);
  });

  it("shows delete confirmation dialog when Delete is clicked", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const deleteOption = await screen.findByRole("menuitem", { name: /delete case/i });
    await user.click(deleteOption);

    // Dialog should appear
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    // The same true words in every delete box: restorable from Settings for 30 days, its files and log gone at once.
    expect(
      screen.getByText(/You can restore it for 30 days from Recently deleted in Settings, under Support\. Its documents and recruitment log are erased now and can’t be restored\./),
    ).toBeInTheDocument();
  });

  it("shows case name in delete confirmation", async () => {
    mockCaseData.mockReturnValue(
      createMockCaseData({
        employerName: "Delete Test Corp",
        positionTitle: "Test Position",
      })
    );

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const deleteOption = await screen.findByRole("menuitem", { name: /delete case/i });
    await user.click(deleteOption);

    expect(
      await screen.findByText(/Delete Test Corp - Test Position/i)
    ).toBeInTheDocument();
  });

  it("has Cancel button in delete dialog", { timeout: 30000 }, async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const deleteOption = await screen.findByRole("menuitem", { name: /delete case/i });
    await user.click(deleteOption);

    expect(await screen.findByRole("button", { name: /cancel/i })).toBeInTheDocument();
  });

  it("closes dialog when Cancel is clicked", { timeout: 30000 }, async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const deleteOption = await screen.findByRole("menuitem", { name: /delete case/i });
    await user.click(deleteOption);

    const cancelButton = await screen.findByRole("button", { name: /cancel/i });
    await user.click(cancelButton);

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("navigates to /cases after successful delete", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const deleteOption = await screen.findByRole("menuitem", { name: /delete case/i });
    await user.click(deleteOption);

    const confirmButtons = await screen.findAllByRole("button", { name: /delete case/i });
    const confirmButton = confirmButtons[confirmButtons.length - 1];
    await user.click(confirmButton);

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/cases");
    });
  });
});

// ARCHIVE/REOPEN TESTS

describe("CaseDetailPage - Close and Reopen", () => {
  beforeEach(() => {
    resetMocks();
    mockUpdate.mockResolvedValue(undefined);
    mockReopenCase.mockResolvedValue({ success: true, newCaseStatus: "pwd", newProgressStatus: "working" });
  });

  it("calls update mutation with closed status on Close case", async () => {
    mockCaseData.mockReturnValue(createMockCaseData({ caseStatus: "pwd" }));

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const archiveOption = await screen.findByRole("menuitem", { name: /close case/i });
    await user.click(archiveOption);

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ caseStatus: "closed" })
      );
    });
  });

  it("calls reopenCase mutation on Reopen", async () => {
    mockCaseData.mockReturnValue(
      createMockCaseData({
        caseStatus: "closed",
        pwdDeterminationDate: "2024-01-15",
      })
    );

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const reopenOption = await screen.findByRole("menuitem", { name: /reopen case/i });
    await user.click(reopenOption);

    await waitFor(() => {
      expect(mockReopenCase).toHaveBeenCalled();
    });
  });

  it("reopens case without recruitment (status determined by backend)", async () => {
    mockCaseData.mockReturnValue(
      createMockCaseData({
        caseStatus: "closed",
        pwdDeterminationDate: "2024-01-15",
      })
    );

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const reopenOption = await screen.findByRole("menuitem", { name: /reopen case/i });
    await user.click(reopenOption);

    await waitFor(() => {
      expect(mockReopenCase).toHaveBeenCalled();
    });
  });

  it("reopens case with recruitment (status determined by backend)", { timeout: 30000 }, async () => {
    mockReopenCase.mockReset().mockResolvedValue({ success: true, newCaseStatus: "recruitment", newProgressStatus: "working" });
    mockCaseData.mockReturnValue(
      createMockCaseData({
        caseStatus: "closed",
        sundayAdFirstDate: "2024-02-01",
      })
    );

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const reopenOption = await screen.findByRole("menuitem", { name: /reopen case/i });
    await user.click(reopenOption);

    await waitFor(() => {
      expect(mockReopenCase).toHaveBeenCalled();
    });
  });

  it("reopens case with ETA 9089 filing (status determined by backend)", async () => {
    mockReopenCase.mockReset().mockResolvedValue({ success: true, newCaseStatus: "eta9089", newProgressStatus: "filed" });
    mockCaseData.mockReturnValue(
      createMockCaseData({
        caseStatus: "closed",
        eta9089FilingDate: "2024-03-01",
      })
    );

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const reopenOption = await screen.findByRole("menuitem", { name: /reopen case/i });
    await user.click(reopenOption);

    await waitFor(() => {
      expect(mockReopenCase).toHaveBeenCalled();
    });
  });

  it("reopens case with I-140 filing (status determined by backend)", async () => {
    mockReopenCase.mockReset().mockResolvedValue({ success: true, newCaseStatus: "i140", newProgressStatus: "filed" });
    mockCaseData.mockReturnValue(
      createMockCaseData({
        caseStatus: "closed",
        i140FilingDate: "2024-04-01",
      })
    );

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const reopenOption = await screen.findByRole("menuitem", { name: /reopen case/i });
    await user.click(reopenOption);

    await waitFor(() => {
      expect(mockReopenCase).toHaveBeenCalled();
    });
  });
});

// TIMELINE TOGGLE TESTS

describe("CaseDetailPage - The open tab in the address", () => {
  beforeEach(resetMocks);

  it("opens on the tab the address names, and a click puts the new tab in the address", async () => {
    mockSearch = new URLSearchParams("tab=recruitment");
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    expect(screen.getByRole("tab", { name: /Recruitment/ })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("tab", { name: /ETA 9089/ }));
    expect(mockReplace).toHaveBeenCalledWith("/cases/test-id?tab=eta9089", { scroll: false });
    await user.click(screen.getByRole("tab", { name: /Overview/ }));
    expect(mockReplace).toHaveBeenLastCalledWith("/cases/test-id", { scroll: false });
  });

  it("opens on Overview for a tab it doesn't have", async () => {
    mockSearch = new URLSearchParams("tab=billing");
    mockCaseData.mockReturnValue(createMockCaseData());

    await renderPageAndWait("test-id");

    expect(screen.getByRole("tab", { name: /Overview/ })).toHaveAttribute("aria-selected", "true");
  });
});

describe("CaseDetailPage - Timeline Toggle", () => {
  beforeEach(() => {
    resetMocks();
    mockAddToTimeline.mockResolvedValue(undefined);
    mockRemoveFromTimeline.mockResolvedValue(undefined);
  });

  it("offers the timeline toggle beside the menu, which keeps printing, closing and deleting", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    expect(screen.getByRole("button", { name: "Remove from timeline" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /actions/i }));
    expect((await screen.findAllByRole("menuitem")).map((i) => i.textContent)).toEqual(["Print on one page", "Close case", "Delete case"]);
  });

  it("reads the case's own switch: switched off in the form, the page offers to show it and does", async () => {
    mockCaseData.mockReturnValue({ ...createMockCaseData(), showOnTimeline: false });

    const { user } = await renderPageAndWait("test-id");

    await user.click(screen.getByRole("button", { name: "Show on timeline" }));
    await waitFor(() => expect(mockAddToTimeline).toHaveBeenCalledWith({ caseId: "test-id" }));
    expect(mockRemoveFromTimeline).not.toHaveBeenCalled();
  });
});

// DEADLINE DISPLAY TESTS

// Deadline Display tests removed — deadline indicator moved to Next Up section in Overview tab

// ACCESSIBILITY TESTS

describe("CaseDetailPage - Accessibility", () => {
  beforeEach(resetMocks);

  it("the breadcrumb is a labelled navigation", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    await renderPageAndWait("test-id");

    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();
  });

  it("actions button has accessible name", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    expect(actionsButton).toBeInTheDocument();
  });

  it("tab bar has proper ARIA attributes", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    await renderPageAndWait("test-id");

    const tablist = screen.getByRole("tablist");
    expect(tablist).toHaveAttribute("aria-label", "Case detail sections");

    const tabs = within(tablist).getAllByRole("tab");
    const activeTab = tabs.find(tab => tab.getAttribute("aria-selected") === "true");
    expect(activeTab).toBeDefined();
  });

  it("tab panels have proper ARIA attributes", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    await renderPageAndWait("test-id");

    const tabpanel = screen.getByRole("tabpanel");
    expect(tabpanel).toHaveAttribute("id", "tabpanel-overview");
    expect(tabpanel).toHaveAttribute("aria-labelledby", "tab-overview");
  });

  it("delete confirmation dialog has accessible structure", async () => {
    mockCaseData.mockReturnValue(createMockCaseData());

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const deleteOption = await screen.findByRole("menuitem", { name: /delete case/i });
    await user.click(deleteOption);

    // Dialog should have heading
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /delete case/i })).toBeInTheDocument();
  });
});

// ERROR HANDLING TESTS

describe("CaseDetailPage - Error Handling", () => {
  beforeEach(resetMocks);

  it("handles delete mutation error gracefully", async () => {
    mockRemove.mockRejectedValue(new Error("Delete failed"));
    mockCaseData.mockReturnValue(createMockCaseData());

    // Suppress console warnings from handleOperationError / Sentry
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const deleteOption = await screen.findByRole("menuitem", { name: /delete case/i });
    await user.click(deleteOption);

    // Wait for dialog and find confirm button
    const dialog = await screen.findByRole("dialog");
    const dialogButtons = within(dialog).getAllByRole("button");
    const confirmButton = dialogButtons.find((btn) =>
      btn.textContent?.toLowerCase().includes("delete case")
    );

    await act(async () => {
      fireEvent.click(confirmButton!);
    });

    // handleOperationError shows a toast — verify error is handled gracefully
    await waitFor(() => {
      expect(mockRemove).toHaveBeenCalledWith({ id: "test-id" });
    });

    consoleSpy.mockRestore();
  });

  it("handles update mutation error gracefully", async () => {
    mockUpdate.mockRejectedValue(new Error("Update failed"));
    mockCaseData.mockReturnValue(createMockCaseData({ caseStatus: "pwd" }));

    // Suppress console error for this test
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { user } = await renderPageAndWait("test-id");

    const actionsButton = screen.getByRole("button", { name: /actions/i });
    await user.click(actionsButton);

    const archiveOption = await screen.findByRole("menuitem", { name: /close case/i });
    await user.click(archiveOption);

    // handleOperationError shows a toast — verify mutation was attempted
    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalled();
    });

    consoleSpy.mockRestore();
  });
});

describe("CaseDetailPage - an H-1B or H-2 case", () => {
  beforeEach(resetMocks);

  it("opens on its own overview, with none of the green card's tabs or its PERM stage", async () => {
    mockCaseData.mockReturnValue(createMockCaseData({ caseType: "h1b", lcaStartDate: "2099-10-01" }));

    await renderPageAndWait("test-id");

    expect(screen.getByRole("heading", { level: 2, name: "What's ahead on this H-1B case" })).toBeInTheDocument();
    expect(screen.queryByTestId("overview-tab")).toBeNull();
    for (const tab of ["Recruitment", "ETA 9089", "I-140", "Green card"]) {
      expect(screen.queryByRole("tab", { name: new RegExp(`^${tab}`) })).toBeNull();
    }
    expect(screen.queryByTestId("case-stage-badge")).toBeNull();
    // No green card case for the same person: no ways past six years.
    expect(screen.queryByRole("heading", { name: "Ways past six years" })).toBeNull();
  });

  it("shows an H-1B case the ways past six years from the same person's green card case", async () => {
    mockCaseData.mockReturnValue(createMockCaseData({ caseType: "h1b", beneficiaryIdentifier: "Jane D." }));
    mockGreenCardForPerson.mockReturnValue({ _id: "gc1", employerName: "Acme", beneficiaryIdentifier: "Jane D.", caseStatus: "i140", eta9089FilingDate: "2019-05-01" });

    await renderPageAndWait("test-id");

    expect(screen.getByRole("heading", { level: 2, name: "Ways past six years" })).toBeInTheDocument();
  });

  it("leaves the ways past six years off an H-2 case", async () => {
    mockCaseData.mockReturnValue(createMockCaseData({ caseType: "h2b", beneficiaryIdentifier: "Jane D." }));
    mockGreenCardForPerson.mockReturnValue({ _id: "gc1", employerName: "Acme", beneficiaryIdentifier: "Jane D.", caseStatus: "i140", eta9089FilingDate: "2019-05-01" });

    await renderPageAndWait("test-id");

    expect(screen.getByRole("heading", { level: 2, name: "What's ahead on this H-2B case" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Ways past six years" })).toBeNull();
  });
});
