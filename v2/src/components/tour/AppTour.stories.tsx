import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useEffect, useState, type ReactNode } from "react";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { render } from "react-email";

import type { ActionMode } from "@/components/chat/ActionModeToggle";
import { ChatPanel } from "@/components/chat/ChatPanel";
import Header from "@/components/layout/Header";
import { OnboardingProvider } from "@/components/onboarding/OnboardingProvider";
import { AuthProvider } from "@/lib/contexts/AuthContext";
import type { DisplayMessage } from "@/hooks/useChatWithPersistence";
import { DeadlineDigest, type DeadlineDigestProps } from "@/emails/DeadlineDigest";
import { DashboardPageClient } from "../../app/(authenticated)/dashboard/DashboardPageClient";
import { CasesPageClient } from "../../app/(authenticated)/cases/CasesPageClient";
import { CaseDetailPageClient } from "../../app/(authenticated)/cases/[id]/CaseDetailPageClient";
import { EditCasePageClient } from "../../app/(authenticated)/cases/[id]/edit/EditCasePageClient";
import { AddCasePageClient } from "../../app/(authenticated)/cases/new/AddCasePageClient";
import { CalendarPageClient } from "../../app/(authenticated)/calendar/CalendarPageClient";
import { TimelinePageClient } from "../../app/(authenticated)/timeline/TimelinePageClient";
import { NotificationsPageClient } from "../../app/(authenticated)/notifications/NotificationsPageClient";
import { SettingsPageClient } from "../../app/(authenticated)/settings/SettingsPageClient";
import { fakeClient, TOUR_CASE_IDS, TourConvex } from "./fakeConvex";
import { installTourFetch } from "./fakeFetch";
import fixtures from "./tour-fixtures.json";

/**
 * The signed-in app's real pages, drawn from a sample firm's recorded data
 * (see fakeConvex.tsx). The attorney page's product pictures are captured from
 * these stories by scripts/capture-tour.mjs and encoded by scripts/tour_shots.py.
 */

const [, TIDEWATER, JUNIPER] = TOUR_CASE_IDS;

installTourFetch();

/**
 * The detail page reads its params with React's use(). A promise already
 * marked fulfilled is read at once, so the page never suspends on it.
 */
const JUNIPER_PARAMS = Object.assign(Promise.resolve({ id: JUNIPER! }), {
  status: "fulfilled" as const,
  value: { id: JUNIPER! },
});

/**
 * The signed-in layout's main column, with the header only where a picture shows the app's frame (the dashboard):
 * on the others it would take room from the page, and each picture already has its own address bar.
 */
function AppShell({ children, extra, header }: { children: ReactNode; extra?: Record<string, unknown>; header?: boolean }) {
  return (
    <TourConvex extra={extra}>
      <AuthProvider>
        <OnboardingProvider>
          <div id="tour-capture" className="bg-background text-foreground">
            {/* The header reads the sign-in's actions, so it gets the auth provider over the same recorded client. */}
            {header ? (
              <ConvexAuthProvider client={fakeClient} storageNamespace="tour">
                <Header />
              </ConvexAuthProvider>
            ) : null}
            {/* The sample firm holds none of DOL's figures, so the estimate cards would only say they couldn't load them. */}
            <style>{'section[aria-label="DOL decision estimate"],section[aria-labelledby="decisions-title"]{display:none}'}</style>
            <main className="relative mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 break-words sm:px-8">{children}</main>
          </div>
        </OnboardingProvider>
      </AuthProvider>
    </TourConvex>
  );
}

type Stored = { _id: string; role: "user" | "assistant"; content: string; createdAt: number; toolCalls?: DisplayMessage["toolCalls"] };
const conversation = Object.entries(fixtures).find(([k]) => k.startsWith("conversationMessages:list "))?.[1] as Stored[] | undefined;
const MESSAGES: DisplayMessage[] = (conversation ?? []).map((m) => ({
  id: m._id,
  role: m.role,
  content: m.content,
  timestamp: m.createdAt,
  ...(m.toolCalls ? { toolCalls: m.toolCalls } : {}),
}));

const meta = {
  title: "Tour/App pages",
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true } },
} satisfies Meta;
export default meta;
type Story = StoryObj;

export const Dashboard: Story = {
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: "/dashboard" } } },
  render: () => (
    <AppShell header>
      <DashboardPageClient />
    </AppShell>
  ),
};

export const Cases: Story = {
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: "/cases" } } },
  render: () => (
    <AppShell>
      <CasesPageClient />
    </AppShell>
  ),
};

export const CaseDetail: Story = {
  name: "Case detail",
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: `/cases/${JUNIPER}` } } },
  render: () => (
    <AppShell>
      <CaseDetailPageClient params={JUNIPER_PARAMS} />
    </AppShell>
  ),
};

export const EditCase: Story = {
  name: "Edit case",
  parameters: {
    nextjs: { appDirectory: true, navigation: { pathname: `/cases/${TIDEWATER}/edit`, segments: [["id", TIDEWATER]] } },
  },
  render: () => (
    <AppShell>
      <EditCasePageClient />
    </AppShell>
  ),
};

/**
 * A sample H-1B case's page. The recording holds green card cases only, so this one is written here: invented people,
 * an invented company and made-up numbers, dated around the recording's day.
 */
const H1B_ID = "000000000000000000000010027cases";
const H1B_PARAMS = Object.assign(Promise.resolve({ id: H1B_ID }), { status: "fulfilled" as const, value: { id: H1B_ID } });
const H1B_EXTRA: Record<string, unknown> = {
  [`cases:get ${JSON.stringify({ id: H1B_ID })}`]: {
    _id: H1B_ID,
    _creationTime: 1798117200000,
    createdAt: 1798117200000,
    updatedAt: 1798117200000,
    caseType: "h1b",
    employerName: "Larkspur Robotics",
    positionTitle: "Machine Learning Engineer",
    beneficiaryIdentifier: "R. Okafor",
    caseStatus: "pwd",
    progressStatus: "working",
    lcaFilingDate: "2026-09-28",
    lcaCertificationDate: "2026-10-05",
    lcaStartDate: "2026-12-24",
    lcaEndDate: "2029-12-23",
    h1bFilingDate: "2026-10-12",
    h1bApprovalDate: "2026-12-02",
    h1bStartDate: "2026-12-24",
    h1bEndDate: "2029-12-23",
    h1bFirstStatusDate: "2023-12-24",
    additionalRecruitmentMethods: [],
    rfiEntries: [],
    rfeEntries: [],
    notes: [],
    documents: [],
    calendarSyncEnabled: true,
    calendarEventIds: {},
    showOnTimeline: true,
    isFavorite: false,
    isPinned: false,
    isProfessionalOccupation: false,
    priorityLevel: "normal",
  },
};

export const WorkVisaCase: Story = {
  name: "H-1B case",
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: `/cases/${H1B_ID}` } } },
  render: () => (
    <AppShell extra={H1B_EXTRA}>
      <CaseDetailPageClient params={H1B_PARAMS} />
    </AppShell>
  ),
};

/** A new case's empty form, as Add case opens it. */
export const NewCase: Story = {
  name: "New case",
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: "/cases/new" } } },
  render: () => (
    <AppShell>
      <AddCasePageClient />
    </AppShell>
  ),
};

export const Calendar: Story = {
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: "/calendar" } } },
  render: () => (
    <AppShell>
      <CalendarPageClient />
    </AppShell>
  ),
};

export const Timeline: Story = {
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: "/timeline" } } },
  render: () => (
    <AppShell>
      <TimelinePageClient />
    </AppShell>
  ),
};

export const Notifications: Story = {
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: "/notifications" } } },
  render: () => (
    <AppShell>
      <NotificationsPageClient />
    </AppShell>
  ),
};

/** Settings, open at the notification preferences (the tab comes from the URL, as on the site). */
export const SettingsNotifications: Story = {
  name: "Settings, notifications",
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: "/settings", query: { tab: "notifications" } } } },
  render: () => (
    <AppShell>
      <SettingsPageClient />
    </AppShell>
  ),
};

/** Settings, open at Google Calendar sync. */
export const SettingsCalendar: Story = {
  name: "Settings, calendar sync",
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: "/settings", query: { tab: "calendar-sync" } } } },
  render: () => (
    <AppShell>
      <SettingsPageClient />
    </AppShell>
  ),
};

/** Settings, open at quiet hours. */
export const SettingsQuietHours: Story = {
  name: "Settings, quiet hours",
  parameters: { nextjs: { appDirectory: true, navigation: { pathname: "/settings", query: { tab: "quiet-hours" } } } },
  render: () => (
    <AppShell>
      <SettingsPageClient />
    </AppShell>
  ),
};

/** The assistant panel on its own, as it opens over a page, its mode switch on Ask first. */
function AssistantPanel() {
  const [mode, setMode] = useState<ActionMode>("confirm");
  return (
    <TourConvex>
      {/* Sizes are inline: the styles leave story files out, so a class only a story names draws nothing. */}
      <div id="tour-capture" className="bg-background" style={{ width: 420, height: 640 }}>
        <ChatPanel
          messages={MESSAGES}
          input=""
          onInputChange={() => {}}
          onSend={() => {}}
          status="ready"
          onClose={() => {}}
          actionMode={mode}
          onActionModeChange={setMode}
        />
      </div>
    </TourConvex>
  );
}

export const Assistant: Story = {
  render: () => <AssistantPanel />,
};

const DIGEST = (fixtures as Record<string, unknown>)["tour:digest"] as Pick<DeadlineDigestProps, "items">;

/** Today's reminder email, rendered to HTML by the same renderer the sender uses. */
function DigestEmail() {
  const [html, setHtml] = useState("");
  useEffect(() => {
    void render(<DeadlineDigest userName="Jordan" items={DIGEST.items} />).then(setHtml);
  }, []);
  return (
    <div id="tour-capture" className="bg-white" style={{ width: 640 }}>
      {html ? <iframe title="Reminder email" srcDoc={html} className="block w-full border-0" style={{ height: 900 }} /> : null}
    </div>
  );
}

export const ReminderEmail: Story = {
  name: "Reminder email",
  render: () => <DigestEmail />,
};
