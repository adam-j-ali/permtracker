/**
 * Dashboard Queries
 *
 * The dashboard's queries:
 * 1. getDeadlines - every deadline, grouped by urgency
 * 2. getWaitingCases - the cases waiting on a decision the app can date
 * 3. getSummary - case counts by stage, with subtexts
 * 4. getRecentActivity - the cases changed most recently
 */

import { ownKindTag } from "./lib/road/caseRoadView";
import type { Doc } from "./_generated/dataModel";
import { query } from "./_generated/server";
import { casesAccountOrNull, shows } from "./lib/caseAccount";
import { petitionFormOf } from "./lib/perm/greenCard";
import { caseTypeOf } from "./lib/perm/workVisa";
import { givenNameOf } from "./lib/caseLabel";
import { ownTitleAlone, unnamedRowName } from "./lib/caseWhose";
import { shownProgress } from "./lib/perm/statusCalculation";
import {
  extractDeadlines,
  groupDeadlinesByUrgency,
  createDeadlineItem,
  buildPwdSubtext,
  mapDeadlineType,
} from "./lib/dashboardHelpers";
import { readShownCases, shownBy } from "./lib/teamCases";
import { daysBetween, easternDay } from "./lib/time";
import { openTodosOf, todoLabel, TODO_TYPE, type Todo } from "./lib/todos";
import { lastStepOf } from "./lib/lastStep";
import { readWithMainFacts } from "./lib/derivativeRead";
import { waitingCaseRow, waitsOnDecision } from "./lib/waitingCase";
import { loggers } from "./lib/logging";
import { hasRecruitmentStep } from "./lib/perm/recruitment/isRecruitmentComplete";

const log = loggers.dashboard;
import type {
  DeadlineItem,
  RecentActivityItem,
  CaseStatus,
  ProgressStatus,
  PwdBreakdown,
} from "./lib/dashboardTypes";
import { RECENT_ACTIVITY_SHOWN } from "./lib/dashboardTypes";

/** The most cases read for it, past the deleted ones and any the person's choice leaves out. */
const RECENT_ACTIVITY_READ = 100;

/**
 * Get all deadlines grouped by urgency
 * Returns deadlines from active (non-closed, non-deleted) cases
 *
 * NOTE: This query loads all cases to extract deadlines. For users with
 * very large case counts (1000+), consider implementing server-side
 * deadline extraction with indexed deadline dates.
 */
export const getDeadlines = query({
  args: {},
  handler: async (ctx) => {
    // Use null-safe auth check to gracefully handle sign-out transitions
    const account = await casesAccountOrNull(ctx);
    if (account === null) {
      // Return empty result during sign-out or unauthenticated state
      return {
        overdue: [],
        thisWeek: [],
        thisMonth: [],
        later: [],
      };
    }

    // Fetch non-deleted cases for user with reasonable limit
    // Most users have <100 cases, limit prevents unbounded growth
    const { cases, held, others: givenTodos } = await readShownCases(ctx, account);

    // Filter out closed cases
    const activeCases = cases.filter((c) => c.caseStatus !== "closed");
    const named = held.filter((c) => c.caseStatus !== "closed");

    // Extract deadlines from all active cases
    const todayISO = easternDay();
    const allDeadlines: DeadlineItem[] = [];

    // The person's own to-dos on a case (lib/todos.ts), in the same groups, marked as theirs.
    const pushTodos = (caseDoc: Doc<"cases">, todos: Todo[]) => {
      const ownTitle = unnamedRowName(caseDoc, named);
      for (const todo of todos) {
        allDeadlines.push(
          createDeadlineItem({
            caseId: caseDoc._id,
            caseNumber: caseDoc.caseNumber,
            employerName: caseDoc.employerName,
            beneficiaryName: caseDoc.beneficiaryIdentifier ?? "",
            ...givenNameOf(caseDoc),
            ...(ownTitle ? { ownTitle } : {}),
            positionTitle: caseDoc.positionTitle,
            type: TODO_TYPE,
            noteId: todo.noteId,
            label: todoLabel(todo.words),
            dueDate: todo.day,
            daysUntil: daysBetween(todayISO, todo.day),
            caseStatus: caseDoc.caseStatus as CaseStatus,
            progressStatus: caseDoc.progressStatus as ProgressStatus,
          }),
        );
      }
    };
    // A to-do given to the person shown counts for them, whoever has its case.
    for (const { c, todos } of givenTodos) pushTodos(c, todos);

    for (const caseDoc of activeCases) {
      try {
        const partialDeadlines = extractDeadlines(caseDoc, todayISO);
        const ownTitle = unnamedRowName(caseDoc, named);

        // Build full DeadlineItem objects from extracted deadlines
        for (const extracted of partialDeadlines) {
          const deadline = createDeadlineItem({
            caseId: caseDoc._id,
            caseNumber: caseDoc.caseNumber,
            employerName: caseDoc.employerName,
            beneficiaryName: caseDoc.beneficiaryIdentifier ?? "",
            ...givenNameOf(caseDoc),
            ...(ownTitle ? { ownTitle } : {}),
            positionTitle: caseDoc.positionTitle,
            type: mapDeadlineType(extracted.type, extracted.daysUntil),
            label: extracted.label,
            ...(extracted.adName ? { adName: extracted.adName } : {}),
            dueDate: extracted.date,
            daysUntil: extracted.daysUntil,
            caseStatus: caseDoc.caseStatus as CaseStatus,
            progressStatus: caseDoc.progressStatus as ProgressStatus,
          });

          allDeadlines.push(deadline);
        }

        pushTodos(caseDoc, openTodosOf(caseDoc));
      } catch (error) {
        // Log error but continue processing other cases - don't fail entire query
        log.error('Failed to extract deadlines for case', {
          resourceId: caseDoc._id,
          error: error instanceof Error ? error.message : String(error),
        });
        // Note: no ctx.scheduler available in queries for error recording
      }
    }

    // Group by urgency and sort
    const groups = groupDeadlinesByUrgency(allDeadlines);

    // Return without totalCount (tests expect just the 4 arrays)
    return {
      overdue: groups.overdue,
      thisWeek: groups.thisWeek,
      thisMonth: groups.thisMonth,
      later: groups.later,
    };
  },
});

/**
 * The cases waiting on a decision the app can date: a wage request or a PERM at DOL, a petition, an I-485 or a road's own
 * request at USCIS. The dashboard dates each in the browser by the case page's own rule (src/lib/cases/decisionsAhead.ts),
 * so this sends what that rule reads (WAITING_CASE_FIELDS) and no day of its own. The sample and a duplicate wait on nothing.
 */
export const getWaitingCases = query({
  args: {},
  handler: async (ctx) => {
    const account = await casesAccountOrNull(ctx);
    if (account === null) return [];
    const active = (await readShownCases(ctx, account)).cases.filter((c) => c.caseStatus !== "closed" && !c.isSample && !c.duplicateOf);
    return (await readWithMainFacts(ctx, active.filter(waitsOnDecision))).map((c) => waitingCaseRow(c, active));
  },
});

/** The tile for cases with no I-485 (ownKindTag), present only when there is one. */
type OtherKinds = { otherKinds?: { count: number; subtext: string; progress?: number } };
/** The cases the person's choice of whose to see leaves out (lib/teamCases.ts), so none shown never reads as none held. */
type NotShown = { notShown?: { count: number } };

/**
 * Get case counts by status with subtexts
 * Returns summary of cases grouped by caseStatus with progress breakdowns
 *
 * OPTIMIZED (Phase 2.2): Single-pass aggregation instead of 20+ filter() calls
 */
export const getSummary = query({
  args: {},
  handler: async (ctx) => {
    // Use null-safe auth check to gracefully handle sign-out transitions
    const account = await casesAccountOrNull(ctx);
    if (account === null) {
      // Return empty result during sign-out or unauthenticated state
      return {
        pwd: { count: 0, subtext: "" },
        recruitment: { count: 0, subtext: "" },
        eta9089: { count: 0, subtext: "" },
        i140: { count: 0, subtext: "" },
        i130: { count: 0, subtext: "" },
        i485: { count: 0, subtext: "" },
        consular: { count: 0, subtext: "" },
        complete: { count: 0, subtext: "" },
        closed: { count: 0, subtext: "" },
        duplicates: { count: 0, subtext: "" },
        workVisa: { count: 0, subtext: "" },
        // Never sent empty; named here so the answer's type carries it.
        ...({} as OtherKinds & NotShown),
      };
    }

    // Fetch non-deleted cases for user with reasonable limit
    const { cases, held } = await readShownCases(ctx, account);

    // SINGLE-PASS AGGREGATION: Count all breakdowns in one loop
    // This replaces 20+ sequential filter() calls with O(n) complexity
    const counts = {
      // PWD breakdowns
      pwd: { total: 0, working: 0, filed: 0 },
      // Recruitment breakdowns
      recruitment: { total: 0, readyToStart: 0, inProgress: 0 },
      // ETA 9089 breakdowns
      eta9089: { total: 0, prep: 0, rfi: 0, filed: 0 },
      // I-140 breakdowns; an approved I-140 stays here until the case moves past it
      i140: { total: 0, prep: 0, rfe: 0, filed: 0, approved: 0 },
      // A family case's petition, the I-130, counted the I-140's way
      i130: { total: 0, prep: 0, rfe: 0, filed: 0, approved: 0 },
      // Past the I-140: the I-485 or the consulate
      i485: { total: 0, prep: 0, filed: 0, interview: 0, decided: 0 },
      consular: { total: 0, prep: 0, filed: 0, interview: 0, decided: 0 },
      // Complete: the green card arrived
      complete: 0,
      // Closed/archived
      closed: 0,
      // Duplicates (cases marked as duplicates)
      duplicates: 0,
      // H-1B and H-2 cases (convex/lib/perm/workVisa.ts): counted apart, never in a PERM stage
      workVisa: { total: 0, h1b: 0, h2: 0, cw1: 0 },
    };

    const others = new Map<string, number>();
    const todayISO = easternDay();
    for (const c of cases) {
      const status = c.caseStatus;
      // As the case list shows it: a request for evidence ends with the decision, though the stored status waits for a save.
      const progress = shownProgress(c, todayISO).progressStatus;
      const kind = caseTypeOf(c);
      // An open H-1B or H-2 case has no PERM stage: it counts in its own tile, never under the PWD its stage field holds.
      if (kind !== "green-card" && status !== "closed") {
        if (c.duplicateOf !== undefined) counts.duplicates++;
        else {
          counts.workVisa.total++;
          if (kind === "h1b") counts.workVisa.h1b++;
          else if (kind === "cw1") counts.workVisa.cw1++;
          else counts.workVisa.h2++;
        }
        continue;
      }

      // A road with no I-485 (and an asylum case before one) counts by its kind, never under the stage its field holds.
      const own = status === "closed" || status === "complete" ? null : ownKindTag(c);
      if (own !== null) {
        others.set(own, (others.get(own) ?? 0) + 1);
        if (c.duplicateOf !== undefined) counts.duplicates++;
        continue;
      }

      switch (status) {
        case "pwd":
          counts.pwd.total++;
          // perm_flow.md: "anything that isn't filed is working on it". Filed = filed | approved.
          if (progress === "filed" || progress === "approved") {
            counts.pwd.filed++;
          } else {
            counts.pwd.working++;
          }
          break;

        case "recruitment":
          counts.recruitment.total++;
          // perm_flow.md: "ready to start if nothing there, in progress if at least one filled out", read from the
          // recruitment dates themselves, never the progress picked.
          if (hasRecruitmentStep(c)) {
            counts.recruitment.inProgress++;
          } else {
            counts.recruitment.readyToStart++;
          }
          break;

        case "eta9089":
          counts.eta9089.total++;
          // prep = working | waiting_intake | under_review
          if (progress === "working" || progress === "waiting_intake" || progress === "under_review") {
            counts.eta9089.prep++;
          }
          // rfi = rfi_rfe
          if (progress === "rfi_rfe") {
            counts.eta9089.rfi++;
          }
          // filed = filed | approved
          if (progress === "filed" || progress === "approved") {
            counts.eta9089.filed++;
          }
          break;

        case "i130":
        case "i140": {
          const petition = counts[status];
          petition.total++;
          if (progress === "working" || progress === "waiting_intake" || progress === "under_review") petition.prep++;
          if (progress === "rfi_rfe") petition.rfe++;
          if (progress === "filed") petition.filed++;
          // An approved petition isn't the end: the case is complete when the green card arrives.
          if (progress === "approved") petition.approved++;
          break;
        }

        case "i485":
        case "consular": {
          const path = counts[status];
          path.total++;
          if (progress === "working" || progress === "waiting_intake") path.prep++;
          if (progress === "filed" || progress === "rfi_rfe") path.filed++;
          if (progress === "under_review") path.interview++;
          if (progress === "approved") path.decided++;
          break;
        }

        case "complete":
          counts.complete++;
          break;

        case "closed":
          counts.closed++;
          break;
      }

      // Count duplicates (across all statuses)
      if (c.duplicateOf !== undefined) {
        counts.duplicates++;
      }
    }

    // Build subtexts from counts
    const pwdBreakdown: PwdBreakdown = {
      working: counts.pwd.working,
      filed: counts.pwd.filed,
    };
    const pwdSubtext = buildPwdSubtext(pwdBreakdown) || "0 working";

    // Recruitment subtext
    const recruitmentParts: string[] = [];
    if (counts.recruitment.readyToStart > 0) recruitmentParts.push(`${counts.recruitment.readyToStart} ready to start`);
    if (counts.recruitment.inProgress > 0) recruitmentParts.push(`${counts.recruitment.inProgress} in progress`);
    const recruitmentSubtext = recruitmentParts.join(", ") || "0 ready to start";

    // ETA 9089 subtext
    const eta9089Parts: string[] = [];
    if (counts.eta9089.prep > 0) eta9089Parts.push(`${counts.eta9089.prep} prep`);
    if (counts.eta9089.rfi > 0) eta9089Parts.push(`${counts.eta9089.rfi} RFI`);
    if (counts.eta9089.filed > 0) eta9089Parts.push(`${counts.eta9089.filed} filed`);
    const eta9089Subtext = eta9089Parts.join(", ") || "0 prep";

    // I-140 (and a family case's I-130) subtext: "1 prep, 1 RFE, 2 filed, 1 approved"
    const petitionSubtext = (c: { prep: number; rfe: number; filed: number; approved: number }) => {
      const parts: string[] = [];
      if (c.prep > 0) parts.push(`${c.prep} prep`);
      if (c.rfe > 0) parts.push(`${c.rfe} RFE`);
      if (c.filed > 0) parts.push(`${c.filed} filed`);
      if (c.approved > 0) parts.push(`${c.approved} approved`);
      return parts.join(", ") || "0 prep";
    };
    const i140Subtext = petitionSubtext(counts.i140);

    // Past the I-140: "1 prep, 1 filed, 2 interview, 1 approved"
    const pathSubtext = (c: { prep: number; filed: number; interview: number; decided: number }) => {
      const parts: string[] = [];
      if (c.prep > 0) parts.push(`${c.prep} prep`);
      if (c.filed > 0) parts.push(`${c.filed} filed`);
      if (c.interview > 0) parts.push(`${c.interview} interview`);
      if (c.decided > 0) parts.push(`${c.decided} approved`);
      return parts.join(", ") || "0 filed";
    };
    // How far along the path's cases are: the share whose card is on its way (a progress bar, not a rate).
    const pathProgress = (c: { total: number; decided: number }) =>
      c.total > 0 ? Math.round((c.decided / c.total) * 100) : 0;

    // Calculate progress percentages
    const pwdProgress = counts.pwd.total > 0
      ? Math.round((counts.pwd.filed / counts.pwd.total) * 100)
      : 0;
    const recruitmentProgress = counts.recruitment.total > 0
      ? Math.round((counts.recruitment.inProgress / counts.recruitment.total) * 100)
      : 0;
    const eta9089Progress = counts.eta9089.total > 0
      ? Math.round((counts.eta9089.filed / counts.eta9089.total) * 100)
      : 0;
    const i140Progress = counts.i140.total > 0
      ? Math.round((counts.i140.filed / counts.i140.total) * 100)
      : 0;
    const i130Progress = counts.i130.total > 0
      ? Math.round((counts.i130.filed / counts.i130.total) * 100)
      : 0;

    const otherCount = [...others.values()].reduce((n, v) => n + v, 0);

    return {
      // Sent only when there is one, so the answer keeps its old shape for everyone else.
      ...((otherCount > 0 ? { otherKinds: { count: otherCount, subtext: [...others].map(([name, n]) => `${n} ${name}`).join(", "), progress: 0 } } : {}) as OtherKinds),
      ...((held.length > cases.length ? { notShown: { count: held.length - cases.length } } : {}) as NotShown),
      pwd: {
        count: counts.pwd.total,
        subtext: pwdSubtext,
        progress: pwdProgress,
      },
      recruitment: {
        count: counts.recruitment.total,
        subtext: recruitmentSubtext,
        progress: recruitmentProgress,
      },
      eta9089: {
        count: counts.eta9089.total,
        subtext: eta9089Subtext,
        progress: eta9089Progress,
      },
      i140: {
        count: counts.i140.total,
        subtext: i140Subtext,
        progress: i140Progress,
      },
      i130: {
        count: counts.i130.total,
        subtext: petitionSubtext(counts.i130),
        progress: i130Progress,
      },
      i485: {
        count: counts.i485.total,
        subtext: pathSubtext(counts.i485),
        progress: pathProgress(counts.i485),
      },
      consular: {
        count: counts.consular.total,
        subtext: pathSubtext(counts.consular),
        progress: pathProgress(counts.consular),
      },
      complete: {
        count: counts.complete,
        subtext: "Green card received",
        progress: 100,
      },
      closed: {
        count: counts.closed,
        subtext: "",
        progress: 100,
      },
      workVisa: {
        count: counts.workVisa.total,
        subtext: [counts.workVisa.h1b ? `${counts.workVisa.h1b} H-1B` : "", counts.workVisa.h2 ? `${counts.workVisa.h2} H-2` : "", counts.workVisa.cw1 ? `${counts.workVisa.cw1} CW-1` : ""]
          .filter(Boolean)
          .join(", "),
        progress: 0,
      },
      duplicates: {
        count: counts.duplicates,
        subtext: "Marked as duplicate",
        progress: 0, // No progress concept for duplicates
      },
    };
  },
});

/**
 * Get last 5 updated cases
 * Returns most recently updated cases (non-deleted only)
 * OPTIMIZED: Uses by_user_and_updated_at index instead of collecting all cases
 */
export const getRecentActivity = query({
  args: {},
  handler: async (ctx): Promise<RecentActivityItem[]> => {
    // Use null-safe auth check to gracefully handle sign-out transitions
    const account = await casesAccountOrNull(ctx);
    if (account === null) {
      return [];
    }

    // Newest first, reading on past a deleted case or one the person's choice leaves out until the list is full.
    const { keeps } = await shownBy(ctx, account);
    const recentCases: Doc<"cases">[] = [];
    let read = 0;
    for await (const c of ctx.db
      .query("cases")
      .withIndex("by_user_and_updated_at", (q) => q.eq("userId", account.accountId))
      .order("desc")) {
      if (c.deletedAt === undefined && shows(account, c) && keeps(c)) recentCases.push(c);
      read += 1;
      if (recentCases.length === RECENT_ACTIVITY_SHOWN || read === RECENT_ACTIVITY_READ) break;
    }

    // Build RecentActivityItem array
    const today = easternDay();
    return recentCases.map((c) => ({
      id: c._id,
      caseNumber: c.caseNumber,
      employerName: c.employerName,
      beneficiaryIdentifier: c.beneficiaryIdentifier ?? "",
      ...givenNameOf(c),
      ...((ownTitle) => (ownTitle ? { ownTitle } : {}))(ownTitleAlone(c)),
      positionTitle: c.positionTitle,
      // Added, until something on it changes. After that, the last step its own dates hold.
      ...(c.updatedAt <= c.createdAt ? { action: "Added" } : {}),
      ...((lastStep) => (lastStep ? { lastStep } : {}))(lastStepOf(c, today)),
      timestamp: c.updatedAt ?? c._creationTime,
      caseStatus: c.caseStatus,
      progressStatus: c.progressStatus,
      liveStatus: c.liveStatus,
      ...(c.caseType ? { caseType: c.caseType } : {}),
      petitionForm: petitionFormOf(c),
      ...(c.caseBasis ? { caseBasis: c.caseBasis } : {}),
      ...(c.i485FilingDate ? { i485FilingDate: c.i485FilingDate } : {}),
      ...(c.i485ReceiptDate ? { i485ReceiptDate: c.i485ReceiptDate } : {}),
      ...(c.i485ReceiptNumber ? { i485ReceiptNumber: c.i485ReceiptNumber } : {}),
    }));
  },
});
