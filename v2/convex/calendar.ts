/**
 * Calendar Queries and Mutations
 *
 * Provides functions for the calendar UI feature:
 * 1. getCalendarEvents - Get cases with deadline fields for calendar display
 * 2. getCalendarPreferences - Get user's calendar visibility preferences
 * 3. updateCalendarPreferences - Update hidden cases and deadline types
 */

import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { casesAccountOrNull } from "./lib/caseAccount";
import {
  calendarCaseRow,
  type CaseDeadlineDates,
  type CaseGreenCardDates,
  type CaseI751Dates,
  type CaseN400Dates,
  type CaseI539Dates,
  type CaseOptDates,
  type CasePremiumDates,
  type CasePersonalDocDates,
  type CaseWorkVisaFields,
} from "./lib/caseDates";
import { calendarRoadDays } from "./lib/roadDays";
import type { CalendarRoadDayType } from "./lib/roadDayWords";
import { savedFactUseOpen } from "./lib/savedFactUses";
import { ownDatesOf, type OwnDate } from "./lib/ownDates";
import type { RoadCase } from "./lib/road/caseRoadView";
import { readShownCases } from "./lib/teamCases";
import { easternDay } from "./lib/time";
import { openTodosOf, type Todo } from "./lib/todos";
import { receiptsOfCase } from "./lib/caseReceipts";
import { updateLines } from "./lib/uscisAccountUpdates";
import { readsOf } from "./uscisAccountReads";
import { isCaseComplete, type CaseStatus, type ProgressStatus } from "./lib/perm/statusTypes";
import { buildDefaultProfile } from "./lib/userDefaults";


/**
 * RFI/RFE entry type for calendar data
 */
interface CalendarRfiRfeEntry {
  id: string;
  title?: string;
  description?: string;
  notes?: string;
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate?: string;
  createdAt: number;
}

/**
 * Calendar event data type - case with all deadline-relevant fields
 */
interface CalendarEventData extends CaseDeadlineDates, CaseGreenCardDates, CasePersonalDocDates, CaseI539Dates, CaseI751Dates, CaseN400Dates, CaseOptDates, CasePremiumDates, CaseWorkVisaFields {
  id: Id<"cases">;
  employerName: string;
  beneficiaryIdentifier: string;
  /** The name its owner gave the case (lib/caseLabel.ts). */
  roadName?: string;
  positionTitle: string;
  caseStatus: CaseStatus;
  progressStatus: ProgressStatus;
  caseType?: Doc<"cases">["caseType"];
  caseBasis?: Doc<"cases">["caseBasis"];
  // RFI/RFE entries
  rfiEntries: CalendarRfiRfeEntry[];
  rfeEntries: CalendarRfiRfeEntry[];
  /** A DACA, TPS or asylum case's own days ahead (lib/roadDays.ts), sent only while their switch is on. */
  roadDays?: { type: CalendarRoadDayType; date: string }[];
  /** The saved filings, decisions and appointments of a case off the PERM and family roads (lib/ownDates.ts). */
  ownDates?: OwnDate[];
  /** The case's own to-dos still to be done (lib/todos.ts). */
  todos?: Todo[];
  /** The days of the USCIS account updates this person saved for the case, one each, with the form's stage. */
  updateDays?: { date: string; silent: boolean; form: string }[];
}

/**
 * Calendar preferences type
 */
interface CalendarPreferences {
  hiddenCases: Id<"cases">[];
  hiddenDeadlineTypes: string[];
  showCompleted: boolean; // Show complete cases (the green card received)
  showClosed: boolean; // Show closed/archived cases
}

/**
 * Get calendar events (cases with deadline fields) for the current user
 * @param showCompleted - If true, includes complete cases, whose green card arrived (default: false)
 * @param showClosed - If true, includes closed/archived cases (default: false)
 */
export const getCalendarEvents = query({
  args: {
    showCompleted: v.optional(v.boolean()), // Show complete cases (the green card received)
    showClosed: v.optional(v.boolean()), // Show closed/archived cases
  },
  handler: async (ctx, args): Promise<CalendarEventData[]> => {
    // Use null-safe auth check for graceful sign-out handling
    const account = await casesAccountOrNull(ctx);
    if (account === null) {
      return [];
    }

    // Live cases, newest first (convex/lib/userCases.ts)
    const shown = await readShownCases(ctx, account);
    let filteredCases = shown.cases;

    // Filter out complete cases (the green card received) unless showCompleted is true. An approved I-140
    // isn't complete any more: the I-485 or the consulate comes after it.
    if (args.showCompleted !== true) {
      filteredCases = filteredCases.filter((c) => !isCaseComplete(c));
    }

    // Filter out closed cases unless showClosed is true
    if (args.showClosed !== true) {
      filteredCases = filteredCases.filter((c) => c.caseStatus !== "closed");
    }

    // Map to calendar event data format
    const daysOpen = savedFactUseOpen("roadDays");
    const today = easternDay();
    // A case that isn't the shown person's, with a to-do given to them: its name and the to-do alone, none of its days.
    const given = shown.others.map(({ c, todos }) => ({
      ...calendarCaseRow({
        _id: c._id,
        employerName: c.employerName,
        beneficiaryIdentifier: c.beneficiaryIdentifier,
        roadName: c.roadName,
        positionTitle: c.positionTitle,
        caseStatus: c.caseStatus,
        progressStatus: c.progressStatus,
        caseBasis: c.caseBasis,
      } as Doc<"cases">),
      todos,
    }));
    const saved = new Map((await readsOf(ctx, account.actorId)).map((r) => [r.receipt, r] as const));
    return [...given, ...filteredCases.map((c) => {
      const updates = c.isSample === true ? [] : updateDaysOf(c, saved);
      const days = !daysOpen || c.caseStatus === "closed" ? [] : calendarRoadDays(c, today);
      const own = (ownDatesOf(c as unknown as RoadCase, today) ?? []).filter((d) => d.field);
      const todos = openTodosOf(c);
      return {
        ...calendarCaseRow(c),
        ...(todos.length > 0 ? { todos } : {}),
        ...(days.length > 0 ? { roadDays: days } : {}),
        ...(own.length > 0 ? { ownDates: own } : {}),
        ...(updates.length > 0 ? { updateDays: updates } : {}),
      };
    })];
  },
});

/** One entry a day the person's saved updates name for the case's receipts; silent only when no update that day had a code. */
function updateDaysOf(c: Doc<"cases">, saved: ReadonlyMap<string, Doc<"uscisAccountReads">>): NonNullable<CalendarEventData["updateDays"]> {
  const days = new Map<string, { date: string; silent: boolean; form: string }>();
  for (const { receipt, form } of receiptsOfCase(c)) {
    const read = saved.get(receipt);
    for (const line of read ? updateLines(read) : []) {
      const day = days.get(line.on);
      days.set(line.on, { date: line.on, silent: line.silent && (day?.silent ?? true), form: day?.form ?? form });
    }
  }
  return [...days.values()];
}

/**
 * Get user's calendar preferences (hidden cases and deadline types)
 * Returns empty arrays if not set
 */
export const getCalendarPreferences = query({
  args: {},
  handler: async (ctx): Promise<CalendarPreferences> => {
    // Use null-safe auth check for graceful sign-out handling
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) {
      return {
        hiddenCases: [],
        hiddenDeadlineTypes: [],
        showCompleted: false,
        showClosed: false,
      };
    }

    // Query user profile for calendar preferences
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();

    if (!profile) {
      return {
        hiddenCases: [],
        hiddenDeadlineTypes: [],
        showCompleted: false,
        showClosed: false,
      };
    }

    return {
      hiddenCases: profile.calendarHiddenCases ?? [],
      hiddenDeadlineTypes: profile.calendarHiddenDeadlineTypes ?? [],
      showCompleted: profile.calendarShowCompleted ?? false,
      showClosed: profile.calendarShowClosed ?? false,
    };
  },
});

/**
 * Update user's calendar preferences (hidden cases, deadline types, and visibility toggles)
 * Only updates fields that are provided
 * Creates user profile if it doesn't exist
 */
export const updateCalendarPreferences = mutation({
  args: {
    hiddenCases: v.optional(v.array(v.id("cases"))),
    hiddenDeadlineTypes: v.optional(v.array(v.string())),
    showCompleted: v.optional(v.boolean()), // Show I-140 approved cases
    showClosed: v.optional(v.boolean()), // Show closed/archived cases
  },
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const now = Date.now();

    // The account's one profile, one scheduled for deletion included: its owner still uses the app until that day, and a
    // second profile would break every read that expects one, cancelling the deletion among them.
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();

    // Create profile if it doesn't exist
    if (!profile) {
      // A session outlives its deleted account by a moment: no profile is made for it (as users.ensureUserProfile).
      const user = await ctx.db.get(userId);
      if (!user || user.deletedAt !== undefined) return null;
      const profileId = await ctx.db.insert("userProfiles", {
        ...buildDefaultProfile(userId, { accountMadeAt: user._creationTime }),
        calendarHiddenCases: args.hiddenCases ?? [],
        calendarHiddenDeadlineTypes: args.hiddenDeadlineTypes ?? [],
        calendarShowCompleted: args.showCompleted ?? false,
        calendarShowClosed: args.showClosed ?? false,
      });

      return profileId;
    }

    // Build update object with only provided fields
    const updates: {
      calendarHiddenCases?: Id<"cases">[];
      calendarHiddenDeadlineTypes?: string[];
      calendarShowCompleted?: boolean;
      calendarShowClosed?: boolean;
      updatedAt: number;
    } = { updatedAt: now };

    if (args.hiddenCases !== undefined) {
      updates.calendarHiddenCases = args.hiddenCases;
    }

    if (args.hiddenDeadlineTypes !== undefined) {
      updates.calendarHiddenDeadlineTypes = args.hiddenDeadlineTypes;
    }

    if (args.showCompleted !== undefined) {
      updates.calendarShowCompleted = args.showCompleted;
    }

    if (args.showClosed !== undefined) {
      updates.calendarShowClosed = args.showClosed;
    }

    await ctx.db.patch(profile._id, updates);

    return profile._id;
  },
});
