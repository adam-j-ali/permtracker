/**
 * Records the data the attorney page's product pictures are drawn from.
 *
 * A sample firm's cases go in through the same mutation a real account uses
 * (dates entered field by field through the form's cascade), the reminder
 * job's trigger query and message builders create its notifications, and then
 * every query the pictured pages read is run and its result saved to
 * src/components/tour/tour-fixtures.json. The Storybook stories under "Tour/"
 * serve that file in place of a live backend, and the pages are captured from
 * them.
 *
 * Skipped in ordinary runs. Regenerate with:
 *   UPDATE_TOUR_FIXTURES=1 pnpm exec vitest run tourFixtures --project convex -u
 */
import { describe, expect, it, vi } from "vitest";
import { getFunctionName, type FunctionReference } from "convex/server";

import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { applyCascade } from "../lib/perm";
import { buildDefaultProfile } from "../lib/userDefaults";
import {
  calculatePriority,
  generateNotificationMessage,
  generateNotificationTitle,
  type NotificationType,
} from "../lib/notificationHelpers";
import { groupRemindersByUser, type DigestReminderInput } from "../lib/reminderDigest";
import { createTestContext } from "../../test-utils/convex";

/** The day the pictures are taken on; every sample date sits around it. */
const TOUR_TODAY = "2026-12-28";

/** The dates an attorney types, in the order the form takes them. */
type Entered = Array<[field: string, value: string]>;

interface SampleCase {
  employerName: string;
  positionTitle: string;
  beneficiaryIdentifier: string;
  caseStatus: "pwd" | "recruitment" | "eta9089" | "i140" | "complete" | "closed";
  progressStatus: "working" | "waiting_intake" | "filed" | "approved" | "under_review" | "rfi_rfe";
  isProfessionalOccupation: boolean;
  entered: Entered;
  extra?: Record<string, unknown>;
}

const SAMPLE: SampleCase[] = [
  {
    employerName: "Northwind Analytics",
    positionTitle: "Senior Data Engineer",
    beneficiaryIdentifier: "R. Okafor",
    caseStatus: "recruitment",
    progressStatus: "working",
    isProfessionalOccupation: true,
    entered: [
      ["pwdFilingDate", "2026-07-07"],
      ["pwdDeterminationDate", "2026-10-07"],
      ["jobOrderStartDate", "2026-11-16"],
      ["noticeOfFilingStartDate", "2026-11-16"],
      ["sundayAdFirstDate", "2026-11-22"],
      ["sundayAdSecondDate", "2026-11-29"],
    ],
  },
  {
    employerName: "Tidewater Logistics",
    positionTitle: "Operations Research Analyst",
    beneficiaryIdentifier: "M. Castillo",
    caseStatus: "recruitment",
    progressStatus: "working",
    isProfessionalOccupation: false,
    entered: [
      ["pwdFilingDate", "2026-08-03"],
      ["pwdDeterminationDate", "2026-09-28"],
      ["jobOrderStartDate", "2026-10-19"],
      ["noticeOfFilingStartDate", "2026-10-19"],
      ["sundayAdFirstDate", "2026-10-25"],
      ["sundayAdSecondDate", "2026-11-01"],
    ],
  },
  {
    employerName: "Juniper Biologics",
    positionTitle: "Senior Statistician",
    beneficiaryIdentifier: "A. Lindqvist",
    caseStatus: "eta9089",
    progressStatus: "rfi_rfe",
    isProfessionalOccupation: true,
    entered: [
      ["pwdFilingDate", "2025-11-25"],
      ["pwdDeterminationDate", "2026-02-10"],
      ["jobOrderStartDate", "2026-04-06"],
      ["noticeOfFilingStartDate", "2026-04-06"],
      ["sundayAdFirstDate", "2026-04-12"],
      ["sundayAdSecondDate", "2026-04-19"],
      ["eta9089FilingDate", "2026-06-25"],
    ],
    extra: {
      rfiEntries: [
        {
          id: "rfi-sample-1",
          title: "Request for information",
          description: "DOL asked for the recruitment report and a copy of the posted notice.",
          receivedDate: "2026-12-04",
          responseDueDate: "2027-01-04",
          createdAt: Date.parse("2026-12-04T14:00:00Z"),
        },
      ],
      // The case's journal, so its Notes tab shows a working file.
      notes: [
        {
          id: "note-sample-1",
          content: "RFI in: DOL wants the recruitment report and a copy of the posted notice. Asked HR for the signed notice.",
          createdAt: Date.parse("2026-12-04T15:20:00Z"),
          status: "done",
          priority: "high",
          category: "follow-up",
        },
        {
          id: "note-sample-2",
          content: "HR sent the signed notice of filing and the posting dates. Filed with the RFI documents.",
          createdAt: Date.parse("2026-12-15T18:05:00Z"),
          status: "done",
          priority: "medium",
          category: "document",
        },
        {
          id: "note-sample-3",
          content: "Final review of the recruitment report with the hiring manager before the response goes in.",
          createdAt: Date.parse("2026-12-23T13:40:00Z"),
          status: "pending",
          priority: "high",
          category: "deadline",
          // A to-do of the firm's own, past its day: what the Overdue column shows without a legal date missed.
          dueDate: "2026-12-24",
        },
      ],
    },
  },
  {
    employerName: "Cobalt Freight Systems",
    positionTitle: "Software Engineer II",
    beneficiaryIdentifier: "S. Iyer",
    caseStatus: "i140",
    progressStatus: "working",
    isProfessionalOccupation: true,
    entered: [
      ["pwdFilingDate", "2024-11-26"],
      ["pwdDeterminationDate", "2025-02-04"],
      ["jobOrderStartDate", "2025-03-31"],
      ["noticeOfFilingStartDate", "2025-03-31"],
      ["sundayAdFirstDate", "2025-04-06"],
      ["sundayAdSecondDate", "2025-04-13"],
      ["eta9089FilingDate", "2025-07-07"],
      ["eta9089CertificationDate", "2026-07-16"],
    ],
  },
  {
    employerName: "Larchmont Energy",
    positionTitle: "Grid Systems Engineer",
    beneficiaryIdentifier: "K. Osei",
    caseStatus: "complete",
    progressStatus: "approved",
    isProfessionalOccupation: true,
    entered: [
      ["pwdFilingDate", "2024-05-06"],
      ["pwdDeterminationDate", "2024-07-15"],
      ["jobOrderStartDate", "2024-08-19"],
      ["noticeOfFilingStartDate", "2024-08-19"],
      ["sundayAdFirstDate", "2024-08-25"],
      ["sundayAdSecondDate", "2024-09-01"],
      ["eta9089FilingDate", "2024-11-04"],
      ["eta9089CertificationDate", "2025-08-11"],
      ["i140FilingDate", "2025-09-08"],
      ["i140ReceiptDate", "2025-09-11"],
      ["i140ApprovalDate", "2025-10-06"],
    ],
    extra: { cardReceivedDate: "2026-02-09" },
  },
  {
    employerName: "Sable Point Studios",
    positionTitle: "Product Designer",
    beneficiaryIdentifier: "E. Varga",
    caseStatus: "closed",
    progressStatus: "working",
    isProfessionalOccupation: true,
    entered: [["pwdFilingDate", "2025-03-03"]],
  },
  {
    employerName: "Bellweather Health",
    positionTitle: "Clinical Research Scientist",
    beneficiaryIdentifier: "J. Moreau",
    caseStatus: "eta9089",
    progressStatus: "filed",
    isProfessionalOccupation: true,
    entered: [
      ["pwdFilingDate", "2025-09-08"],
      ["pwdDeterminationDate", "2025-11-17"],
      ["jobOrderStartDate", "2025-12-29"],
      ["noticeOfFilingStartDate", "2025-12-29"],
      ["sundayAdFirstDate", "2026-01-04"],
      ["sundayAdSecondDate", "2026-01-11"],
      ["eta9089FilingDate", "2026-04-15"],
    ],
  },
  {
    employerName: "Halcyon Robotics",
    positionTitle: "Controls Engineer",
    beneficiaryIdentifier: "T. Nakamura",
    caseStatus: "pwd",
    progressStatus: "working",
    isProfessionalOccupation: false,
    entered: [
      ["pwdFilingDate", "2026-10-12"],
      ["pwdDeterminationDate", "2026-12-04"],
    ],
  },
  {
    employerName: "Meridian Microsystems",
    positionTitle: "Firmware Engineer",
    beneficiaryIdentifier: "D. Petrov",
    caseStatus: "pwd",
    progressStatus: "filed",
    isProfessionalOccupation: true,
    entered: [["pwdFilingDate", "2026-11-23"]],
  },
  {
    employerName: "Ashgrove Partners",
    positionTitle: "Financial Analyst",
    beneficiaryIdentifier: "L. Haddad",
    caseStatus: "i140",
    progressStatus: "approved",
    isProfessionalOccupation: true,
    entered: [
      ["pwdFilingDate", "2024-10-28"],
      ["pwdDeterminationDate", "2025-01-06"],
      ["jobOrderStartDate", "2025-02-10"],
      ["noticeOfFilingStartDate", "2025-02-10"],
      ["sundayAdFirstDate", "2025-02-16"],
      ["sundayAdSecondDate", "2025-02-23"],
      ["eta9089FilingDate", "2025-05-05"],
      ["eta9089CertificationDate", "2026-04-27"],
      ["i140FilingDate", "2026-06-01"],
      ["i140ReceiptDate", "2026-06-04"],
      ["i140ApprovalDate", "2026-09-15"],
    ],
  },
];

const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The three extra recruitment steps a professional job needs, from the job order's start. */
function professionalSteps(start: string) {
  return [
    { method: "employer_website", date: addDays(start, 2), startDate: addDays(start, 2), endDate: addDays(start, 32) },
    { method: "job_website_ad", date: addDays(start, 3), startDate: addDays(start, 3), endDate: addDays(start, 33) },
    { method: "job_fair", date: addDays(start, 10), description: "Regional engineering and analytics fair" },
  ];
}

/** What the attorney fills in besides the dates: the job, the wage, the steps. */
const DETAILS: Record<string, Record<string, unknown>> = {
  "Northwind Analytics": {
    socCode: "15-1243", socTitle: "Database Architects", jobOrderState: "WA",
    pwdWageLevel: "Level III", pwdWageAmount: 151320, additionalRecruitmentMethods: professionalSteps("2026-11-16"),
  },
  "Tidewater Logistics": {
    socCode: "15-2031", socTitle: "Operations Research Analysts", jobOrderState: "VA",
    pwdWageLevel: "Level II", pwdWageAmount: 98093,
  },
  "Juniper Biologics": {
    socCode: "15-2041", socTitle: "Statisticians", jobOrderState: "MA",
    pwdWageLevel: "Level III", pwdWageAmount: 128410, additionalRecruitmentMethods: professionalSteps("2026-04-06"),
    jobDescriptionPositionTitle: "Senior Statistician",
    jobDescription:
      "Design and analyze clinical and preclinical studies; write statistical analysis plans; build models in R and SAS; " +
      "review study protocols and report results to regulatory and research teams. Requires a master's degree in " +
      "statistics or biostatistics and 3 years of experience in the job offered.",
  },
  "Cobalt Freight Systems": {
    socCode: "15-1252", socTitle: "Software Developers", jobOrderState: "TX",
    pwdWageLevel: "Level II", pwdWageAmount: 118997, additionalRecruitmentMethods: professionalSteps("2025-03-31"),
  },
  "Bellweather Health": {
    socCode: "19-1042", socTitle: "Medical Scientists", jobOrderState: "MN",
    pwdWageLevel: "Level II", pwdWageAmount: 96637, additionalRecruitmentMethods: professionalSteps("2025-12-29"),
  },
  "Halcyon Robotics": {
    socCode: "17-2071", socTitle: "Electrical Engineers", jobOrderState: "OH",
    pwdWageLevel: "Level II", pwdWageAmount: 92706,
  },
  "Meridian Microsystems": {
    socCode: "15-1252", socTitle: "Software Developers", jobOrderState: "CA",
  },
  "Ashgrove Partners": {
    socCode: "13-2051", socTitle: "Financial and Investment Analysts", jobOrderState: "NY",
    pwdWageLevel: "Level II", pwdWageAmount: 104187, additionalRecruitmentMethods: professionalSteps("2025-02-10"),
  },
};

/** The server's feature switches, on for the recording as they are on the live site. */
const SWITCHES = [
  "ACCOUNT_TIMELINE_OPEN",
  "ALERT_USES_ASK_OPEN",
  "ASYLEE_RELATIVE_OPEN",
  "ASYLUM_COURT_CLOCK_OPEN",
  "ASYLUM_RECEIPT_ALERTS_OPEN",
  "CALENDAR_CASE_NAMES_OPEN",
  "CASE_DRAFTS_OPEN",
  "CASE_NAME_IN_TITLES_OPEN",
  "CASE_OUTCOMES_OPEN",
  "CHAT_INVITES_OPEN",
  "CITIZENSHIP_OPEN",
  "CLIENT_ASKS_OPEN",
  "CLIENT_FIRM_NAME_OPEN",
  "CLIENT_SUGGESTS_OPEN",
  "CONNECTOR_SIGN_IN_OPEN",
  "CONSULAR_REPORT_EXTRAS_OPEN",
  "CONSULATE_MONTH_ALERTS_OPEN",
  "COURT_FOLLOW_OPEN",
  "CW1_CASES_OPEN",
  "DOL_REVIEW_STEPS_OPEN",
  "EARLIER_DATES_OPEN",
  "EMAIL_CHANGE_OPEN",
  "ESTIMATE_MOVED_OPEN",
  "FILING_MONTH_ALERTS_OPEN",
  "FIRM_FOLLOW_OPEN",
  "FIRM_ROADS_OPEN",
  "FIRM_SEES_ACCOUNT_OPEN",
  "FORM_CHECK_OPEN",
  "H1B_FOLLOW_OPEN",
  "H2_APPEAL_OPEN",
  "H4_STATUS_OPEN",
  "I485J_RECEIPTS_OPEN",
  "I485_FOLLOW_OPEN",
  "I539_OPEN",
  "JOBS_FOLLOW_OPEN",
  "JOB_SEARCH_FOLLOW_OPEN",
  "K1_PETITION_DATES_OPEN",
  "N400_REMINDERS_OPEN",
  "NVC_DAY_NOTICE_OPEN",
  "OFFERED_WAGE_OPEN",
  "OPT_REMINDERS_OPEN",
  "OWN_CASE_SHARING_OPEN",
  "OWN_JOB_DESCRIPTION_OPEN",
  "OWN_RECRUITMENT_REMINDERS_OPEN",
  "PASTE_CLIENT_OPEN",
  "PASTE_ESTIMATE_OPEN",
  "PASTE_OFFICE_OPEN",
  "PASTE_SAVE_OPEN",
  "PERSONAL_DOC_DATES_OPEN",
  "PETITION_KIND_OPEN",
  "PREMIUM_FORMS_OPEN",
  "PUBLIC_FIGURES_OPEN",
  "READY_TO_FILE_REMINDER_OPEN",
  "RECEIPT_PASTE_OPEN",
  "RECEIPT_RATING_OPEN",
  "RFE_DAYS_ROWS_OPEN",
  "SHARED_DATES_OPEN",
  "SHARED_VISA_STEP_OPEN",
  "STEM_REPORTS_OPEN",
  "STEP_DETAILS_OPEN",
  "TEAM_OPEN",
  "TELEGRAM_MONTH_OPEN",
  "TPS_FOLLOW_OPEN",
  "TRAVEL_CAUTION_OPEN",
  "TYPED_UPDATES_OPEN",
  "VISA_REFUSAL_OPEN",
  "VISA_STATUS_OPEN",
  "VISA_WAIT_FOLLOW_OPEN",
  "WAITING_ASSISTANT_OPEN",
  "WORK_VISA_DETAILS_OPEN",
];

const snake = (f: string) => f.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (f: string) => f.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/**
 * Run the entered dates through the form's cascade, as typing them would. The
 * cascade speaks the form's snake_case field names; a create takes camelCase.
 */
function cascaded(entered: Entered): Record<string, unknown> {
  let state: Record<string, unknown> = {};
  for (const [field, value] of entered) {
    state = applyCascade(state as never, { field: snake(field), value } as never) as unknown as Record<string, unknown>;
  }
  return Object.fromEntries(
    Object.entries(state)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => [camel(k), v]),
  );
}

describe.skipIf(!process.env.UPDATE_TOUR_FIXTURES)("tour fixtures", () => {
  it("records what the pictured pages read", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TOUR_TODAY}T13:00:00Z`));
    try {
      for (const name of SWITCHES) vi.stubEnv(name, "on");
      const t = createTestContext();

      const userId = (await t.run(async (ctx) => {
        const id = await ctx.db.insert("users", {
          name: "Dana Whitfield",
          email: "dana@whitfield-immigration.example",
          emailVerificationTime: Date.now(),
        });
        await ctx.db.insert("userProfiles", {
          ...buildDefaultProfile(id, { fullName: "Dana Whitfield" }),
          // The role setup saves for a firm: the dashboard, the menu and the tour read the side from it.
          jobTitle: "Immigration Attorney",
          // The one-time question about counting cases in the public figures, already answered.
          countCaseDatesAskedAt: Date.now(),
          // Case updates on, once a day: the Settings picture shows the choice made.
          emailStatusUpdates: true,
          emailStatusUpdatesDaily: true,
          // Every reminder day picked, as a careful firm sets them.
          reminderDaysBefore: [1, 3, 7, 14, 30],
          googleCalendarConnected: true,
          // Quiet hours on, as a busy practice keeps them: the settings tab shows its times.
          quietHoursEnabled: true,
          quietHoursStart: "22:00",
          quietHoursEnd: "08:00",
          pushNotificationsEnabled: true,
        });
        // A verified password sign-in: the reminder job writes only for these.
        await ctx.db.insert("authAccounts", {
          userId: id,
          provider: "password",
          providerAccountId: "dana@whitfield-immigration.example",
          emailVerified: "dana@whitfield-immigration.example",
        });
        return id;
      })) as Id<"users">;
      const as = t.withIdentity({ subject: userId, name: "Dana Whitfield" });

      // An account past its first-run steps, as a working firm's would be.
      await as.mutation(api.onboarding.updateOnboardingStep, { step: "done" });
      await as.mutation(api.onboarding.dismissChecklist, {});

      const caseIds: Id<"cases">[] = [];
      for (const s of SAMPLE) {
        const id = await as.mutation(api.cases.create, {
          employerName: s.employerName,
          positionTitle: s.positionTitle,
          beneficiaryIdentifier: s.beneficiaryIdentifier,
          caseStatus: s.caseStatus,
          progressStatus: s.progressStatus,
          isProfessionalOccupation: s.isProfessionalOccupation,
          ...cascaded(s.entered),
          ...(DETAILS[s.employerName] ?? {}),
          ...(s.extra ?? {}),
        } as never);
        caseIds.push(id as Id<"cases">);
      }

      // The one the firm closed, as closing it from the list does.
      const closed = caseIds[SAMPLE.findIndex((s) => s.caseStatus === "closed")]!;
      await as.mutation(api.cases.bulkUpdateStatus, { ids: [closed], status: "closed", closureReason: "withdrawn" });

      // The reminder job's in-app half: today's reminders from the job's own trigger query, and for each of them the
      // earlier reminder days it has already passed, so the account holds the history a real one would, with the same
      // title, message and priority builders the daily run uses. Anything older than four days has been read.
      const DAY = 86_400_000;
      const today = Date.parse(`${TOUR_TODAY}T13:00:00Z`);
      // Saving the cases wrote their own alerts ("New case created", a stage change, today's reminders); the account
      // shown is a working one, so only the reminder history stays.
      await t.run(async (ctx) => {
        for (const n of await ctx.db.query("notifications").collect()) await ctx.db.delete(n._id);
      });
      const reminders = await t.query(internal.scheduledJobs.getCasesNeedingReminders, {});
      const todaysDigest: DigestReminderInput[] = reminders.map((r) => ({
        userId: r.userId,
        to: r.userEmail,
        userName: "Dana",
        caseId: r.caseId,
        employerName: r.employerName,
        beneficiaryIdentifier: r.beneficiaryIdentifier,
        deadlineType: r.deadlineType,
        deadlineDate: r.deadlineDate,
        daysUntil: r.daysUntilDeadline,
      }));
      for (const r of reminders) {
        let type: NotificationType = "deadline_reminder";
        if (r.deadlineType === "rfi_due") type = "rfi_alert";
        else if (r.deadlineType === "rfe_due") type = "rfe_alert";
        for (const days of [30, 14, 7].filter((d) => d >= r.daysUntilDeadline)) {
          const context = {
            deadlineType: r.deadlineType,
            daysUntilDeadline: days,
            caseLabel: `${r.beneficiaryIdentifier} at ${r.employerName}`,
            deadlineDate: r.deadlineDate,
            employerName: r.employerName,
            beneficiaryIdentifier: r.beneficiaryIdentifier,
          };
          const id = await t.mutation(internal.notifications.createNotification, {
            userId: r.userId,
            caseId: r.caseId,
            type,
            title: generateNotificationTitle(type, context),
            message: generateNotificationMessage(type, context),
            priority: calculatePriority(days, type),
            deadlineDate: r.deadlineDate,
            deadlineType: r.deadlineType,
            daysUntilDeadline: days,
          });
          const sentAt = today - (days - r.daysUntilDeadline) * DAY;
          await t.run(async (ctx) => {
            await ctx.db.patch(id as Id<"notifications">, {
              createdAt: sentAt,
              ...(sentAt < today - 4 * DAY ? { isRead: true, readAt: sentAt + DAY } : {}),
            });
          });
        }
      }
      const notificationCount = await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).length);

      // One assistant exchange, saved through the same mutations the chat uses.
      const conversationId = await as.mutation(api.conversations.create, { title: "Deadlines in the next two weeks" });
      await as.mutation(api.conversationMessages.createUserMessage, {
        conversationId,
        content: "Which of my cases have something due in the next two weeks?",
      });
      await as.mutation(api.conversationMessages.createAssistantMessage, {
        conversationId,
        content:
          "Two cases have a deadline in the next 14 days:\n\n" +
          "- **Juniper Biologics**: RFI response due **January 4** (7 days).\n" +
          "- **Cobalt Freight Systems**: I-140 due **January 11** (14 days), the day the certification expires.\n\n" +
          "Add both to your calendar?",
        toolCalls: [
          {
            tool: "queryCases",
            arguments: JSON.stringify({ deadlineWithinDays: 14 }),
            result: JSON.stringify({ count: 2 }),
            status: "success",
            executedAt: Date.now(),
          },
        ],
      } as never);

      const out: Record<string, unknown> = { "tour:today": TOUR_TODAY };
      // Today's reminder email, grouped by the job's own function.
      const [digest] = groupRemindersByUser(todaysDigest);
      // The email service's answer: the account is on the product-updates list.
      out["marketingEmail:getMarketingSubscriptionStatus {}"] = true;
      out["tour:digest"] = digest ? { userName: digest.userName, items: digest.items } : null;
      const record = async (fn: FunctionReference<"query">, args: Record<string, unknown> = {}) => {
        out[`${getFunctionName(fn)} ${JSON.stringify(args)}`] = await as.query(fn, args as never);
      };

      await record(api.users.currentUser);
      await record(api.users.currentUserProfile);
      await record(api.users.getActionMode);
      await record(api.timeline.getPreferences);
      // The timeline page: its cases over the saved range, and every case for its picker.
      await record(api.timeline.getCasesForTimeline, { timeRange: 12 });
      await record(api.cases.list, {});
      await record(api.dashboard.getDeadlines);
      await record(api.dashboard.getSummary);
      await record(api.dashboard.getRecentActivity);
      await record(api.calendar.getCalendarPreferences);
      await record(api.calendar.getCalendarEvents, {});
      await record(api.notifications.getNotificationStats);
      await record(api.notifications.getUnreadCount);
      await record(api.notifications.getNotifications, {});
      for (const id of caseIds) await record(api.cases.get, { id });
      const listArgs = { activeOnly: true, sortBy: "deadline", sortOrder: "asc", page: 1, pageSize: 12 };
      await record(api.cases.listFiltered, listArgs);
      await record(api.cases.readCoverage);
      await record(api.onboarding.getOnboardingState);
      await record(api.jobDescriptionTemplates.list);
      await record(api.userCaseOrder.getCaseOrder);
      await record(api.googleAuth.isGoogleCalendarConnected);
      await record(api.deadlineEnforcement.isEnforcementEnabled);
      await record(api.emailPrefs.mine);
      await record(api.deadlineEnforcement.getAutoClosureAlerts);
      await record(api.dolProcessingTimes.getLatest);
      await record(api.conversations.list);
      await record(api.conversationMessages.list, { conversationId });
      // What today's screens also ask: every switch on (the site has switched each feature on), answered for this firm.
      await record(api.notifications.getRecentNotifications, { limit: 5 });
      for (const fn of [
        api.caseReceipts.mine,
        api.dashboard.getWaitingCases,
        api.receiptPaste.room,
        api.teamCases.load,
        api.uscisAccountReads.pasteSaveIsOpen,
        api.users.caseCounting,
        api.firmUpdates.lastUpdatesForFirm,
        api.users.countCasesAsk,
        api.users.isAdmin,
        api.calendarFeeds.listMine,
        api.cases.getCasesWithEventsCount,
        api.cases.getSyncEligibleCaseCount,
        api.citizenship.isOpen,
        api.clientAsks.mine,
        api.clientAsks.settingShown,
        api.clientCaseLinks.sharedDates,
        api.clientCaseLinks.sharedWithMe,
        api.groups.names,
        api.i485jReceipts.isOpen,
        api.myRoad.asylumCourtClockOpen,
        api.myRoad.caseDraftsOpen,
        api.myRoad.caseOutcomesOpen,
        api.myRoad.cw1CasesOpen,
        api.myRoad.dolReviewStepsOpen,
        api.myRoad.firmRoads,
        api.myRoad.h2AppealOpen,
        api.myRoad.h4StatusOpen,
        api.myRoad.n400RemindersOpen,
        api.myRoad.offeredWageOpen,
        api.myRoad.openRoads,
        api.myRoad.optRemindersOpen,
        api.myRoad.petitionKindOpen,
        api.myRoad.premiumFormsOpen,
        api.myRoad.stepDetailsOpen,
        api.myRoad.visaRefusalOpen,
        api.myRoad.workVisaDetailsOpen,
        api.nvcDayNotices.isOpen,
        api.savedFactUses.mine,
        api.suggestedDates.isOpen,
        api.team.mine,
        api.teamCases.people,
        api.telegramAccount.state,
        api.uscisAccountReads.noticesMine,
        api.uscisAccountReads.pasteClientIsOpen,
        api.uscisAccountReads.updatesMine,
        api.visaStatus.isOpen,
        api.visaStatus.mine,
      ]) await record(fn);
      for (const id of caseIds) {
        for (const fn of [
          api.caseReceipts.forCase,
          api.clientAsks.forFirm,
          api.clientCaseLinks.accountForFirm,
          api.clientCaseLinks.forCase,
          api.groups.names,
          api.households.forCase,
          api.households.possibleOthers,
          api.recruitmentApplicants.listForCase,
          api.reminderRecipients.forCase,
          api.suggestedDates.forFirm,
          api.teamCases.people,
        ]) await record(fn, { caseId: id });
        await record(api.cases.greenCardForPerson, { id });
      }
      out["tour:caseIds"] = caseIds;

      expect(notificationCount).toBeGreaterThan(0);
      await expect(`${JSON.stringify(out, null, 2)}\n`).toMatchFileSnapshot(
        "../../src/components/tour/tour-fixtures.json",
      );
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    }
  });
});
