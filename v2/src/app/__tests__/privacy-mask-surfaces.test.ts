import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The privacy mask for screen sharing (src/lib/privacyMask.ts) blurs what carries `data-private`. The homepage and
 * its FAQ promise it, so every signed-in surface that shows a client's details keeps the mark: a part that loses it
 * shows a name on a shared screen and the promise is false again. Each file below names why it's listed.
 */

const SRC = join(process.cwd(), "src");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");

const SURFACES: Record<string, string> = {
  // The case list
  "components/admin/SupportInboxView.tsx": "senders' names, addresses, subjects and words on the admin mail screen",
  "components/admin/SupportReplyBox.tsx": "the address a reply goes to, the name it greets and its words",
  "components/cases/CaseCard.tsx": "a case's employer",
  "components/cases/CaseWho.tsx": "the person under a case's heading, on every card and row",
  "components/cases/CaseCardParts.tsx": "a case's notes",
  "components/cases/CaseListRow.tsx": "a case's name in the list view",
  "components/cases/CaseFilterBar.tsx": "the search box, which holds a name or a number",
  "components/cases/MyCasesList.tsx": "the number on a person's own road",
  "components/cases/ImportModal.tsx": "employers and people in an import",
  "app/(authenticated)/cases/CasesPageClient.tsx": "the case named in Delete and Archive",
  // The case page
  "app/(authenticated)/cases/[id]/CaseDetailPageClient.tsx": "the title, the line under it, the case number, the trail",
  "app/(authenticated)/components/AppBreadcrumb.tsx": "a trail step that names a case",
  "components/cases/detail/PublicNumber.tsx": "case and receipt numbers on the tabs",
  "components/cases/detail/OverviewTab.tsx": "the wage request's number",
  "components/cases/detail/ETA9089Tab.tsx": "the ETA 9089's case number",
  "components/cases/detail/I140Tab.tsx": "the I-140's receipt",
  "components/cases/detail/GreenCardTab.tsx": "the green card's receipts",
  "components/cases/detail/CaseEmployerLine.tsx": "the employer's page link",
  "components/cases/detail/EmployerRecordCard.tsx": "the employer's page link",
  "components/cases/detail/LayoffCheckCard.tsx": "the employer in the WARN check",
  "components/cases/detail/HouseholdCard.tsx": "family members' cases and receipts",
  "components/invites/InvitePeople.tsx": "the invited client's or colleague's email address",
  "components/settings/TeamSection.tsx": "whose team the person is on",
  "components/layout/TeamStrip.tsx": "whose cases a colleague is working on",
  "components/cases/detail/ReminderRecipientCard.tsx": "the second person's email address",
  "components/cases/detail/CaseNumberSuggestion.tsx": "the employer and DOL's matching numbers",
  "components/cases/detail/DocumentsTab.tsx": "a document's name and its preview",
  "components/cases/detail/NotesTab.tsx": "a case's notes",
  "components/cases/detail/CaseField.tsx": "a person's own numbers and names, and an H-1B or H-2 case's",
  "components/cases/detail/recruitment/ApplicantLog.tsx": "an applicant's reference",
  "components/cases/detail/RecruitmentResultsCard.tsx": "the recruitment summary, which names the employer",
  "components/cases/detail/Ac21Card.tsx": "the green card case's person and employer",
  "components/cases/detail/StepInquiryLines.tsx": "a client's office and the dates from their receipt, in when USCIS can be asked",
  "components/receipts/ReceiptParts.tsx": "a receipt number",
  "components/forms/sections/BasicInfoSection.tsx": "the employer, the person and the case numbers being typed",
  "components/forms/sections/caseFieldRenderers.tsx": "receipt and DOL numbers being typed",
  "components/forms/DolNumberFinder.tsx": "the client's employer and the DOL numbers that match it",
  "components/forms/NotesJournal.tsx": "notes",
  "components/cases/DeleteCaseDialog.tsx": "the case named in Delete",
  "app/(authenticated)/cases/[id]/edit/EditCasePageClient.tsx": "the case's name above its form",
  "app/(authenticated)/cases/new/AddCasePageClient.tsx": "a duplicate's employer and person",
  "app/(authenticated)/cases/shared/[linkId]/SharedCasePageClient.tsx": "a shared case's name and numbers",
  // The calendar
  "components/calendar/CalendarEvent.tsx": "the employer on a deadline",
  "components/calendar/CalendarMobileList.tsx": "the employer and the case in the list",
  "components/calendar/CalendarView.tsx": "the grid's native tooltip, left plain while masked",
  // The dashboard and the timeline
  "components/dashboard/widget-primitives.tsx": "each row's case name",
  "components/dashboard/AutoClosureAlertBanner.tsx": "a closed case's name",
  "components/dashboard/MyReceiptsWidget.tsx": "receipt numbers",
  "components/dashboard/MyWatchesWidget.tsx": "a followed case, receipt or employer",
  "components/dashboard/RoadNumberForm.tsx": "a number being typed",
  "components/greenCard/WaitingHome.tsx": "a person's own receipt",
  "components/greenCard/YourGreenCard.tsx": "a person's own numbers",
  "components/timeline/TimelineRow.tsx": "a case's name",
  "components/timeline/CaseSelectionItem.tsx": "a case's name",
  "components/timeline/CaseSelectionModal.tsx": "the search box",
  // Search, notifications, the header, Settings, the assistant
  "components/search/AppSearchPalette.tsx": "the box, each case found, a typed number, recent searches",
  "components/search/RecentSearches.tsx": "recent searches under a box, and the person's own numbers above them",
  "components/search/OwnLines.tsx": "the person's own bulletin lines and priority dates on the public bulletin tools",
  "components/notifications/NotificationDropdown.tsx": "a notice's message and its case",
  "components/notifications/NotificationList.tsx": "a notice's message and its case",
  "hooks/useNotificationToasts.ts": "a new notice's message in its toast",
  "components/layout/Header.tsx": "the account's name or address",
  "components/settings/ProfileSection.tsx": "the account's email address",
  "components/settings/NotificationPreferencesSection.tsx": "the address a test email goes to",
  "components/settings/MailSubscriptionsCard.tsx": "the alerts' address and what they follow",
  "components/settings/CalendarSyncSection.tsx": "the Google account's address",
  "components/settings/CalendarAddressesSection.tsx": "each case's calendar name",
  "components/settings/RecentlyDeletedCases.tsx": "a deleted case's name",
  "components/onboarding/steps/CreateCaseStep.tsx": "the first case's employer and person",
  "components/onboarding/steps/CompletionStep.tsx": "the first case's name",
  "components/chat/ChatMessage.tsx": "the assistant's replies, which name cases",
  "components/chat/ChatHistory.tsx": "a conversation's title",
  "components/chat/ChatInput.tsx": "a question being typed",
  "components/chat/ToolCallCard.tsx": "a tool's arguments",
  "components/chat/InChatConfirmationCard.tsx": "an action's arguments",
};

/** Where a to-do's own words are printed beside lines that aren't private, and the mark they carry there. */
const TODO_WORDS: Record<string, RegExp> = {
  "components/dashboard/DeadlineItem.tsx": /data-private=\{deadline\.noteId/,
  "components/dashboard/DeadlinesPrintSheet.tsx": /data-private=\{d\.noteId/,
  "components/greenCard/YourDates.tsx": /data-private=\{d\.noteId/,
  "components/calendar/CalendarEvent.tsx": /ownWords \? <span data-private>\{title\}[\s\S]*ownWords=\{event\.deadlineType === TODO_TYPE\}|data-private=\{event\.deadlineType === TODO_TYPE/,
  "components/calendar/CalendarMobileList.tsx": /TODO_TYPE \? <span data-private>/,
  "components/calendar/CalendarView.tsx": /TODO_TYPE \? todoLabel\(""\)/,
  "components/calendar/NextDue.tsx": /ownWords=\{e\.deadlineType === TODO_TYPE\}/,
  "components/calendar/MyCalendar.tsx": /data-private=\{isTodoLabel\(words\)/,
  "components/todos/CaseTodos.tsx": /data-private/,
};

describe("the privacy mask's surfaces", () => {
  it.each(Object.entries(TODO_WORDS))("%s marks a to-do's words", (file, mark) => {
    expect(read(file)).toMatch(mark);
  });

  it.each(Object.entries(SURFACES))("%s marks %s", (file, _why) => {
    expect(read(file)).toMatch(/data-private|"data-private"|isPrivate|currentIsPrivate|usePrivacyMaskOn/);
  });

  it("every signed-in part that prints a case's name marks it", () => {
    // A part that names a case through caseTitle() and draws it (JSX) carries the mark, or hands the name to a part
    // that does (WidgetRow marks its own title).
    const HANDS_IT_ON = new Set(["components/dashboard/RecentActivityCard.tsx", "components/dashboard/DeadlineItem.tsx", "components/dashboard/UscisUpdatesWidget.tsx"]);
    const roots = ["app/(authenticated)", "components/cases", "components/calendar", "components/dashboard", "components/timeline",
      "components/notifications", "components/settings", "components/search", "components/onboarding", "components/greenCard"];
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
          if (name !== "__tests__") walk(path);
        } else if (name.endsWith(".tsx") && !name.includes(".test.") && !name.includes(".stories.")) files.push(path);
      }
    };
    roots.forEach((r) => walk(join(SRC, r)));
    const unmarked = files
      .map((path) => relative(SRC, path))
      .filter((file) => /caseTitle\(/.test(read(file)) && !/data-private|isPrivate/.test(read(file)) && !HANDS_IT_ON.has(file));
    expect(unmarked).toEqual([]);
  });

  it("is wired into the app: the switch in its layout, the boot script before paint, and the rules in the CSS", () => {
    expect(read("app/(authenticated)/layout.tsx")).toMatch(/<PrivacyMask \/>/);
    expect(read("app/layout.tsx")).toMatch(/__html: PRIVACY_MASK_BOOT/);
    const css = read("app/globals.css");
    expect(css).toContain("html.privacy-mask [data-private],");
    expect(css).toMatch(/@media print \{\s*html\.privacy-mask \[data-private\] \{ visibility: hidden !important; \}/);
    // A field being typed in stays readable.
    expect(css).toContain("html.privacy-mask [data-private]:is(input, textarea, select):focus,");
    // Never a filter on text: it would make a card's title the containing block of the link layer covering the card.
    expect(css).not.toMatch(/html\.privacy-mask \[data-private\][^{]*\{[^}]*filter/);
  });
});
