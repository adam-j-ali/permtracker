/**
 * Chat Case Data Query Functions
 * ==============================
 *
 * Flexible case query functions for the AI chatbot to access case data.
 * These functions provide powerful filtering and field projection capabilities
 * while maintaining proper authentication and authorization.
 *
 * @module chatCaseData
 */

import { shownWorker, WORKER_PLACEHOLDER } from "./lib/caseLabel";
import { casesNamedIn, roadMeant } from "./lib/namedCases";
import { roadShownOf } from "./lib/ownRoad";
import { FUZZY_MATCH_MIN, everyWordScore } from "./lib/fuzzy";
import { casesTable } from "./lib/casesTable";
import { query } from "./_generated/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { savedUpdates } from "./firmUpdates";
import { casesAccountOrNull, membershipOf, readAccountCases } from "./lib/caseAccount";
import { readUserCases } from "./lib/userCases";
import { sideOf } from "./lib/audience";
import { pendingFiling } from "./lib/filingInHand";
import { eta9089Filed, filedWithoutDay } from "./lib/perm/filed";
import { lastUpdate } from "./lib/lastUpdates";
import { ownCaseDeadlineLabel } from "./lib/perm/deadlines/ownCaseWords";
import { EMPLOYER_KEPT_FIELDS } from "./lib/perm/recruitment/employerKept";
import { cantFileLine } from "./lib/perm/recruitment/filingShut";
import { filingOpensOn, shownProgress } from "./lib/perm/statusCalculation";
import { dayInZone } from "./lib/time";
import { buildDeadlineInput, DEADLINE_LABELS, extractActiveDeadlines, isDolReviewDeadlineType, isI751DeadlineType, isK1DeadlineType, isN400DeadlineType, isOptDeadlineType, isPersonalDocDeadlineType, type LooseDeadlineCaseData } from "./lib/perm/deadlines";
import { isWorkVisaDetailDeadline } from "./lib/workVisaDetails";
import { LATER_DECISION_FIELDS } from "./lib/laterDecisions";
import { withoutFirmDetails } from "./lib/firmDetails";
import { caseForAssistant, filesInWords } from "./lib/caseForAssistant";
import { caseRoadOf, isCaseBasis, PERSONAL_ONLY_BASES, PERSONAL_ONLY_COPIES, PERSONAL_ONLY_FIELDS, requestsInDates, withoutPersonalOnlyDetails } from "./lib/perm/greenCard";
import { withoutOwnFilingRequests } from "./lib/perm/rfeForms";
import { dolRequestsLeft, requestsLeft } from "./lib/perm/openRequests";
import { withoutPersonalDocDates } from "./lib/personalDocDates";
import { CASE_TYPES, caseTypeOf } from "./lib/perm/workVisa";
import { matchesStage } from "./lib/road/caseRoadView";
import { longDate, weekdayName } from "./lib/months";

/**
 * Type for case document from database
 */
type CaseDoc = Doc<"cases">;

/** The most cases one answer lists, and how many it lists unless asked for fewer. */
const MOST_LISTED = 100;
/** How much of a message is read for the case it names. */
const MOST_WORDS = 4_000;

/** The requests for evidence the assistant's filters may count: none on a filing of the person's own. */
const assistantRequests = (c: CaseDoc) => withoutOwnFilingRequests(c.caseBasis, c.rfeEntries);

/**
 * The deadlines the assistant's filters may count. It never reads the days a passport, an I-94 or a visa stamp end, an I-539's, an
 * I-751 case's two days, a K-1's day to marry by, a naturalization case's first day to file, an OPT case's days, a PERM's wage review and supervised recruitment or USCIS's premium day on a form other than the I-140
 * (perm/greenCard.ts PERSONAL_ONLY_FIELDS), so no
 * filter counts them either: a count would say a day the assistant isn't given. Nor a request for evidence on a filing
 * of the person's own (perm/rfeForms.ts isOwnFilingRequest).
 */
function assistantDeadlines(caseData: CaseDoc, todayISO: string) {
  return extractActiveDeadlines(buildDeadlineInput({ ...withoutPersonalDocDates(caseData), rfeEntries: assistantRequests(caseData) } as LooseDeadlineCaseData), todayISO).filter(
    (d) => !isPersonalDocDeadlineType(d.type) && !isI751DeadlineType(d.type) && !isK1DeadlineType(d.type) && !isN400DeadlineType(d.type) && !isOptDeadlineType(d.type) && !isDolReviewDeadlineType(d.type) && !isWorkVisaDetailDeadline(d.type) && !d.premiumForm,
  );
}

const isPersonalKind = (c: CaseDoc) => isCaseBasis(c.caseBasis) && PERSONAL_ONLY_BASES.has(c.caseBasis);

/**
 * Those deadlines as the answer carries them, soonest first (an overdue one leads): what each is, its day with the
 * weekday, and the days left. A case that only matched a filter left the assistant to guess which date had, and the
 * dates it was handed don't hold an RFI's, an audit's, a denial's or an H-1B's. On a case whose kind is the person's
 * own business the name is the plain one: a request's form would name the kind (greenCard.ts requestsInDates). Someone
 * waiting on their own case reads the last day for a step their employer takes, as their home does.
 */
function deadlinesInWords(c: CaseDoc, todayISO: string, waiting: boolean, withinDays?: number) {
  const plain = isPersonalKind(c);
  return assistantDeadlines(c, todayISO)
    .filter((d) => withinDays === undefined || d.daysUntil <= withinDays)
    .sort((a, b) => a.daysUntil - b.daysUntil)
    .map((d) => ({ what: plain ? DEADLINE_LABELS[d.type] : waiting ? ownCaseDeadlineLabel(d.type, d.label, d.adName) : d.label, date: d.date, weekday: weekdayName(d.date), daysLeft: d.daysUntil }));
}

/** The days to a case's nearest deadline, an overdue one below zero; a case with none sorts last. */
const nearestDeadline = (c: CaseDoc, todayISO: string) => Math.min(Infinity, ...assistantDeadlines(c, todayISO).map((d) => d.daysUntil));

/** A PERM case with its ETA 9089 still to file. */
const stillToFile = (c: CaseDoc): boolean => caseTypeOf(c) === "green-card" && caseRoadOf(c) === "perm" && c.caseStatus !== "closed" && !eta9089Filed(c);

/** When an unfiled ETA 9089 can go in, in words: a window told as two dates was listed under what holds a case back. */
function canFile(c: CaseDoc, today: string): { canFileEta9089?: string } {
  if (!stillToFile(c)) return {};
  const opens = filingOpensOn(c);
  if (!opens) return { canFileEta9089: "Not yet: its recruitment doesn't have all its dates." };
  const until = c.filingWindowCloses ? `, through ${longDate(c.filingWindowCloses)}` : "";
  return { canFileEta9089: opens <= today ? `Now${until}.` : `From ${longDate(opens)}${until}.` };
}

/**
 * Check if a case has any overdue deadlines.
 *
 * Delegates to centralized extractActiveDeadlines from perm/deadlines module
 * which handles supersession logic (e.g., PWD expiration inactive after ETA 9089 filed).
 *
 * @param caseData - The case document to check
 * @param todayISO - Today's date in ISO format (YYYY-MM-DD)
 * @returns True if any active deadline is past due (daysUntil < 0)
 */
function hasOverdueDeadline(caseData: CaseDoc, todayISO: string): boolean {
  const deadlines = assistantDeadlines(caseData, todayISO);
  return deadlines.some((d) => d.daysUntil < 0);
}

/**
 * Check if a case has any deadline within N days.
 *
 * Delegates to centralized extractActiveDeadlines from perm/deadlines module
 * which handles supersession logic.
 *
 * @param caseData - The case document to check
 * @param days - Number of days to check ahead
 * @param todayISO - Today's date in ISO format (YYYY-MM-DD)
 * @returns True if any active deadline is within the specified days (0 <= daysUntil <= days)
 */
function hasDeadlineWithinDays(
  caseData: CaseDoc,
  days: number,
  todayISO: string
): boolean {
  const deadlines = assistantDeadlines(caseData, todayISO);
  return deadlines.some((d) => d.daysUntil >= 0 && d.daysUntil <= days);
}

/**
 * Check if a case has any RFI still waiting for an answer (lib/perm/openRequests.ts)
 *
 * @param caseData - The case document to check
 * @returns True if case has at least one unresponded RFI
 */
function hasActiveRfi(caseData: CaseDoc): boolean {
  return dolRequestsLeft(caseData, caseData.rfiEntries ?? []).some((entry) => !entry.responseSubmittedDate);
}

/**
 * Check if a case has any RFE still waiting for an answer (lib/perm/openRequests.ts)
 *
 * @param caseData - The case document to check
 * @returns True if case has at least one unresponded RFE
 */
function hasActiveRfe(caseData: CaseDoc): boolean {
  return requestsLeft(caseData, assistantRequests(caseData)).some((entry) => !entry.responseSubmittedDate);
}

/** Lower case, every run of punctuation or space as one space. */
function words(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Whether a case matches what someone typed, ignoring case and punctuation:
 * "Acme Inc" finds "ACME, Inc.", "G-100-26282-123456" finds the number written
 * without its dashes, "acme devops" finds an Acme case whose title says
 * DevOps, and "gogle" finds Google (the site's one matcher, lib/fuzzy.ts).
 * Searches the employer, the worker, the position title, the SOC title, every
 * case number the case carries, and the notes.
 */
export function caseMatchesSearch(c: CaseDoc, query: string): boolean {
  const q = words(query);
  if (q.length === 0) return true;
  const fields = [
    c.employerName,
    c.beneficiaryIdentifier,
    c.positionTitle,
    c.socTitle,
    c.caseNumber,
    c.internalCaseNumber,
    c.pwdCaseNumber,
    c.eta9089CaseNumber,
    c.i140ReceiptNumber,
    ...(c.notes ?? []).filter((n) => n.status !== "deleted").map((n) => n.content),
  ].filter((f): f is string => typeof f === "string" && f.length > 0);
  const haystack = ` ${fields.map(words).join(" | ")} `;
  if (q.split(" ").every((token) => haystack.includes(token))) return true;
  // A number or name typed with its spaces and dashes left out.
  const compact = q.replace(/ /g, "");
  if (compact.length >= 4 && haystack.replace(/[ |]/g, "").includes(compact)) return true;
  // A typo in a word, forgiven the way the site's searches forgive it; every
  // word still has to be found.
  return everyWordScore(query, fields) >= FUZZY_MATCH_MIN;
}

/**
 * Project case fields for response
 * Returns only the requested fields, or all fields if returnAllFields is true
 *
 * @param caseData - Full case document
 * @param fields - Array of field names to include
 * @param returnAllFields - If true, return all fields regardless of fields array
 * @returns Projected case data
 */
// An immigration court and its hearings are kept only for the reminders and the calendar (lib/courtHearings.ts), so
// the assistant never reads them.
// So are an asylum case's details, a TPS case's, a DACA case's, the field office and the NVC case number (their lines
// name the case page alone).
const HIDDEN_FIELDS = new Set<string>([
  "userId",
  "employerFein",
  ...PERSONAL_ONLY_COPIES,
  "immigrationCourt",
  "courtHearings",
  ...PERSONAL_ONLY_FIELDS,
]);

/**
 * Fields never said to be empty, on any case: some cases hold theirs back, and "not saved" on the others would tell the
 * two apart.
 */
const NEVER_CALLED_EMPTY = new Set<string>([...HIDDEN_FIELDS, "caseBasis", "tags", ...LATER_DECISION_FIELDS, ...EMPLOYER_KEPT_FIELDS]);

/** The import's placeholder reads "Name needed" to the assistant too. */
const workerAsShown = <T extends Record<string, unknown>>(out: T): T =>
  out.beneficiaryIdentifier === WORKER_PLACEHOLDER ? { ...out, beneficiaryIdentifier: shownWorker(WORKER_PLACEHOLDER) } : out;

function projectFields(
  caseData: CaseDoc,
  fields: string[] | undefined,
  returnAllFields: boolean
): Record<string, unknown> {
  // The firm's groups and who each to-do is given to never reach the assistant (lib/firmDetails.ts).
  const read = withoutFirmDetails(caseData);
  // Always include _id
  const result: Record<string, unknown> = {
    _id: read._id,
  };

  if (returnAllFields || !fields || fields.length === 0) {
    return { ...caseForAssistant(caseData), documents: filesInWords(read.documents) };
  }

  // Return only requested fields, a later decision never on a case whose kind is the person's own business
  const personal = isPersonalKind(read);
  for (const field of fields) {
    if (personal && (LATER_DECISION_FIELDS as readonly string[]).includes(field)) continue;
    if (field in read && !HIDDEN_FIELDS.has(field)) {
      result[field] = field === "documents" ? filesInWords(read.documents) : (read as Record<string, unknown>)[field];
    }
    if (field === "rfeEntries") result[field] = requestsInDates(read.caseBasis, read.rfeEntries);
    if (field === "caseBasis" && isCaseBasis(result.caseBasis) && PERSONAL_ONLY_BASES.has(result.caseBasis)) delete result.caseBasis;
  }

  return result;
}

/**
 * Whether the case about to be changed is the one a person's words name, and the others they name: the chat asks before
 * every change to one case, so a page left open on another case is never changed for the one they meant.
 */
export const casesNamed = query({
  args: {
    caseId: v.id("cases"),
    words: v.string(),
    /** A waiting person's latest messages, when the case picked should be checked against their own road. */
    whoseFrom: v.optional(v.string()),
  },
  returns: v.object({
    /** Their own road, when the words name no case and the one picked is another of the same kind. */
    theirRoad: v.optional(v.object({ caseId: v.id("cases"), employerName: v.string(), beneficiaryIdentifier: v.string(), positionTitle: v.string() })),
    thisOne: v.boolean(),
    /** Named by an employer that has more than one case, so the words alone don't say which. */
    oneOfSeveral: v.boolean(),
    others: v.array(v.object({ caseId: v.id("cases"), employerName: v.string(), beneficiaryIdentifier: v.string(), positionTitle: v.string() })),
  }),
  handler: async (ctx, args) => {
    const account = await casesAccountOrNull(ctx);
    if (!account || !args.words.trim()) return { thisOne: false, oneOfSeveral: false, others: [] };
    const all = (await readAccountCases(ctx, account)).cases;
    const { by, cases: named } = casesNamedIn(args.words.slice(0, MOST_WORDS), all);
    const asNamed = (c: CaseDoc) => ({
      caseId: c._id,
      employerName: c.employerName,
      beneficiaryIdentifier: shownWorker(c.beneficiaryIdentifier),
      positionTitle: c.positionTitle,
    });
    const road = args.whoseFrom && named.length === 0 ? roadMeant(args.whoseFrom.slice(0, MOST_WORDS), all, args.caseId) : null;
    return {
      ...(road ? { theirRoad: asNamed(road) } : {}),
      thisOne: named.some((c) => c._id === args.caseId),
      oneOfSeveral: by === "employer" && named.length > 1,
      others: named
        .filter((c) => c._id !== args.caseId)
        .slice(0, 5)
        .map(asNamed),
    };
  },
});

/**
 * Flexible case query with all filter options
 *
 * This is the primary query function for the chatbot to retrieve case data.
 * It supports extensive filtering, field projection, and aggregation options.
 *
 * ## Filter Options
 * - `caseStatus`: Filter by case stage (pwd, recruitment, eta9089, i130, i140, i485, consular, complete, closed)
 * - `progressStatus`: Filter by progress status (working, waiting_intake, waiting_period, filed, approved, under_review, rfi_rfe)
 * - `hasRfi`: Filter for cases with active RFI requests
 * - `hasRfe`: Filter for cases with active RFE requests
 * - `hasOverdueDeadline`: Filter for cases with any overdue deadline
 * - `deadlineWithinDays`: Filter for cases with deadlines within N days
 * - `searchText`: Text search (see caseMatchesSearch): employer, worker, job titles, every case number, notes; case and punctuation ignored
 * - `isProfessionalOccupation`: Filter for cases marked as professional occupation (requires Bachelor's degree)
 *
 * ## Projection Options
 * - `fields`: Array of field names to return (default: all fields)
 * - `returnAllFields`: If true, return all fields regardless of fields array
 *
 * ## Aggregation Options
 * - `countOnly`: If true, return only the count of matching cases
 * - `limit`: Maximum number of cases to return (default: 100). By deadline, every late case and the next one ahead come whatever the limit
 *
 * @example
 * // Get all cases in recruitment stage
 * queryCases({ caseStatus: "recruitment" })
 *
 * @example
 * // Get cases with overdue deadlines, only return key fields
 * queryCases({
 *   hasOverdueDeadline: true,
 *   fields: ["employerName", "beneficiaryIdentifier", "pwdExpirationDate"]
 * })
 *
 * @example
 * // Count cases with deadlines in next 7 days
 * queryCases({ deadlineWithinDays: 7, countOnly: true })
 *
 * @example
 * // Search for cases by employer name
 * queryCases({ searchText: "Tech Corp" })
 */
export const queryCases = query({
  args: {
    // Status filters (lowercase values matching schema)
    caseStatus: v.optional(
      casesTable.validator.fields.caseStatus
    ),
    progressStatus: v.optional(casesTable.validator.fields.progressStatus),
    // The kind of case: a green card, an H-1B or an H-2 one
    caseType: v.optional(v.union(...CASE_TYPES.map((kind) => v.literal(kind)))),

    // RFI/RFE filters
    hasRfi: v.optional(v.boolean()),
    hasRfe: v.optional(v.boolean()),

    // The agency a case waits on, for the furthest filing with no decision yet
    waitingAt: v.optional(v.union(v.literal("DOL"), v.literal("USCIS"))),
    // Every PERM case whose ETA 9089 isn't filed, whatever stage it's kept in: "what can be filed now?".
    eta9089NotFiled: v.optional(v.boolean()),

    // Each case's last update from the USCIS account its owner saved. The site asks for it, so an answer carries it only
    // from a release whose Privacy Policy names it.
    accountUpdates: v.optional(v.boolean()),

    // Deadline filters
    hasOverdueDeadline: v.optional(v.boolean()),
    deadlineWithinDays: v.optional(v.number()),

    // Text search
    searchText: v.optional(v.string()),

    // Professional occupation filter
    isProfessionalOccupation: v.optional(v.boolean()),

    // Field projection
    fields: v.optional(v.array(v.string())),
    returnAllFields: v.optional(v.boolean()),

    // Aggregation
    countOnly: v.optional(v.boolean()),
    limit: v.optional(v.number()),
    // "updated": most recently changed first; "created": newest case first (the default order). Asked for on
    // Oct 31 2026: asking which case changed most recently got "my tools don't track that" while every case carries it.
    // "deadline": the nearest deadline first, overdue ones at the top, cases with none last.
    sortBy: v.optional(v.union(v.literal("updated"), v.literal("created"), v.literal("deadline"))),

    // Bulk operation mode - returns minimal data for bulk operations
    // When true, returns only _id, employerName, beneficiaryIdentifier, calendarSyncEnabled
    idsOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    // The account the person's case list shows: their own, or a team's while they work on it (lib/caseAccount.ts).
    const account = await casesAccountOrNull(ctx);

    // Return empty result if not authenticated
    if (account === null) {
      if (args.countOnly) {
        return { count: 0 };
      }
      return { cases: [], count: 0 };
    }

    const userId = account.actorId;
    // A colleague's ids are for reading: the bulk changes work on the person's own cases alone (cases.ts bulk*).
    const ownForBulk = args.idsOnly && account.colleague !== null;
    // Live cases, newest first (convex/lib/userCases.ts). `accountTruncated`
    // goes out with the answer so the assistant can say its answer covers the
    // newest cases only.
    const read = ownForBulk ? await readUserCases(ctx, userId) : await readAccountCases(ctx, account);
    const accountTruncated = read.truncated;
    // Whose cases these are when they aren't the person's own, said on the answer and on each row.
    const teamOf = account.colleague && !ownForBulk ? (await membershipOf(ctx, userId))?.invitedBy : undefined;
    const whose = teamOf
      ? { casesOf: `These cases are on the account of ${teamOf}, which this person works on as a colleague. They aren't the person's own.` }
      : {};

    // Get today's date for deadline comparisons
    // "Today" in the person's own time zone (Eastern if unset): a UTC date is
    // already tomorrow in the evening, which moved "due today" by a day.
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    const todayISO = dayInZone(profile?.timezone);
    const waiting = sideOf(profile) === "waiting";

    // Apply filters
    let filteredCases = read.cases;

    // Apply caseStatus filter
    if (args.caseStatus !== undefined) {
      const stage = args.caseStatus;
      filteredCases = filteredCases.filter((c) => matchesStage(c, stage));
    }

    if (args.caseType !== undefined) {
      filteredCases = filteredCases.filter((c) => caseTypeOf(c) === args.caseType);
    }

    // Apply progressStatus filter: the progress the case's card shows (shownProgress), never a second rule. It's a
    // green card case's, as the stage is.
    if (args.progressStatus !== undefined) {
      filteredCases = filteredCases.filter(
        (c) => caseTypeOf(c) === "green-card" && shownProgress(c, todayISO).progressStatus === args.progressStatus
      );
    }

    // Apply hasRfi filter
    if (args.hasRfi !== undefined) {
      if (args.hasRfi) {
        filteredCases = filteredCases.filter((c) => hasActiveRfi(c));
      } else {
        filteredCases = filteredCases.filter((c) => !hasActiveRfi(c));
      }
    }

    // Apply hasRfe filter
    if (args.hasRfe !== undefined) {
      if (args.hasRfe) {
        filteredCases = filteredCases.filter((c) => hasActiveRfe(c));
      } else {
        filteredCases = filteredCases.filter((c) => !hasActiveRfe(c));
      }
    }

    // What each case waits on, read the way its answer below says it: without what only the person's own pages show.
    const waitsOn = (c: (typeof filteredCases)[number]) => pendingFiling(withoutPersonalOnlyDetails(c), todayISO);
    if (args.waitingAt !== undefined) {
      filteredCases = filteredCases.filter((c) => waitsOn(c)?.agency === args.waitingAt);
    }
    if (args.eta9089NotFiled) filteredCases = filteredCases.filter(stillToFile);

    // Apply hasOverdueDeadline filter
    if (args.hasOverdueDeadline !== undefined) {
      if (args.hasOverdueDeadline) {
        filteredCases = filteredCases.filter((c) =>
          hasOverdueDeadline(c, todayISO)
        );
      } else {
        filteredCases = filteredCases.filter(
          (c) => !hasOverdueDeadline(c, todayISO)
        );
      }
    }

    // Apply deadlineWithinDays filter
    if (args.deadlineWithinDays !== undefined && args.deadlineWithinDays >= 0) {
      filteredCases = filteredCases.filter((c) =>
        hasDeadlineWithinDays(c, args.deadlineWithinDays!, todayISO)
      );
    }

    // Apply text search filter
    if (args.searchText !== undefined && args.searchText.length > 0) {
      const searchQuery = args.searchText;
      filteredCases = filteredCases.filter((c) => caseMatchesSearch(c, searchQuery));
    }

    // Apply professional occupation filter
    if (args.isProfessionalOccupation !== undefined) {
      filteredCases = filteredCases.filter(
        (c) => c.isProfessionalOccupation === args.isProfessionalOccupation
      );
    }

    // Return count only if requested
    if (args.countOnly) {
      return { count: filteredCases.length, accountTruncated, ...whose };
    }

    // Handle idsOnly mode for bulk operations (minimal data, NO limit)
    // This is used by bulk operations with all=true to get ALL case IDs
    if (args.idsOnly) {
      const minimalCases = filteredCases.map((c) => ({
        _id: c._id,
        employerName: c.employerName,
        beneficiaryIdentifier: c.beneficiaryIdentifier === WORKER_PLACEHOLDER ? shownWorker(WORKER_PLACEHOLDER) : c.beneficiaryIdentifier,
        calendarSyncEnabled: c.calendarSyncEnabled,
        caseStatus: c.caseStatus,
      }));
      return {
        totalCount: filteredCases.length,
        returnedCount: minimalCases.length,
        cases: minimalCases,
        accountTruncated,
        ...(ownForBulk ? { ownAccountOnly: true } : {}),
      };
    }

    let limit = args.limit ?? MOST_LISTED;
    if (args.sortBy === "updated") {
      filteredCases = [...filteredCases].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    } else if (args.sortBy === "created") {
      filteredCases = [...filteredCases].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    } else if (args.sortBy === "deadline" || args.hasOverdueDeadline === true || args.deadlineWithinDays !== undefined) {
      // Asked by deadline, the nearest leads, so a list cut at its limit never drops the most urgent case.
      const nearest = new Map(filteredCases.map((c) => [c._id, nearestDeadline(c, todayISO)]));
      filteredCases = [...filteredCases].sort((a, b) => {
        const [x, y] = [nearest.get(a._id)!, nearest.get(b._id)!];
        return x === y ? 0 : x - y;
      });
      // "What's due next?" asked with a limit of one would answer with the latest-running case alone, or skip the late
      // ones: the list holds every late case and the next one ahead.
      const late = filteredCases.filter((c) => nearest.get(c._id)! < 0).length;
      limit = Math.max(limit, Math.min(late + 1, MOST_LISTED));
    }

    const limitedCases = filteredCases.slice(0, limit);

    // Project fields
    // When no fields specified, use a sensible default to avoid huge payloads
    const returnAllFields = args.returnAllFields ?? false;
    let fieldsToProject = args.fields;
    if (!returnAllFields && (!fieldsToProject || fieldsToProject.length === 0)) {
      // Default to commonly needed fields instead of ALL fields
      // This prevents multi-KB payloads that crash LLM processing
      fieldsToProject = [
        "employerName",
        "beneficiaryIdentifier",
        "positionTitle",
        "internalCaseNumber",
        "eta9089CaseNumber",
        "caseType",
        "caseStatus",
        "progressStatus",
        "progressStatusOverride",
        "priorityLevel",
        "isFavorite",
        "isPinned",
        "calendarSyncEnabled",
        "pwdFilingDate",
        "pwdDeterminationDate",
        "pwdExpirationDate",
        "eta9089FilingDate",
        "eta9089CertificationDate",
        "eta9089ExpirationDate",
        "filingWindowOpens",
        "filingWindowCloses",
        "i140FilingDate",
        "i140ApprovalDate",
        // A family case's basis, category and I-130, and past the petition
        "caseBasis",
        "familyCategory",
        "i130FilingDate",
        "i130ApprovalDate",
        "greenCardPath",
        "ebCategory",
        "i485FilingDate",
        "consularInterviewDate",
        "cardReceivedDate",
        "createdAt",
        "updatedAt",
      ];
    }

    const savedOn = args.accountUpdates ? await savedUpdates(ctx, userId) : null;
    /** The newest update the person saved, never one a client only showed, and none on a case whose kind is their own business. */
    const lastSaved = (c: CaseDoc) => {
      const last = savedOn && !isPersonalKind(c) ? lastUpdate(savedOn(withoutPersonalOnlyDetails(c)), null, todayISO) : null;
      if (!last?.lastOn) return null;
      return { on: last.lastOn, update: last.code ? `${last.code}: ${last.meaning}` : last.meaning };
    };

    // Whose each case is on a waiting person's account, so a change they name no case for lands on their own road.
    const ownRoadId = waiting ? roadShownOf(read.cases)?._id : undefined;
    const whoseCase = (c: CaseDoc) => {
      if (!waiting) return {};
      if (c.householdRole === "spouse" || c.householdRole === "child") return { whose: `their ${c.householdRole}'s` };
      return c._id === ownRoadId ? { whose: "their own, the one their home page shows" } : {};
    };

    // The answer names the same progress the filter and the card go by.
    const projectedCases = limitedCases.map((c) => {
      const out = workerAsShown(projectFields(c, fieldsToProject, returnAllFields));
      if (waiting) for (const field of EMPLOYER_KEPT_FIELDS) delete out[field];
      // A filing the case knows by its number alone, so the assistant doesn't read a missing day as a missing filing.
      const undated = filedWithoutDay(withoutPersonalOnlyDetails(c));
      // The case page's own sentence, so the answer never calls a window open that isn't. A closed case has no next filing.
      const cantFile = c.caseStatus === "closed" ? null : cantFileLine(c);
      const pending = waitsOn(c);
      const uscis = lastSaved(c);
      const asked = (args.fields ?? []).filter((f) => f in casesTable.validator.fields);
      const empty = asked.filter((f) => !NEVER_CALLED_EMPTY.has(f) && (c as Record<string, unknown>)[f] == null);
      const filed = {
        ...(teamOf ? { onTheAccountOf: teamOf } : {}),
        ...whoseCase(c),
        ...(empty.length > 0 ? { notSavedYet: empty } : {}),
        ...(uscis ? { lastUscisUpdate: uscis } : {}),
        ...(pending ? { waitingOn: { filing: pending.what, agency: pending.agency, since: pending.filed ?? "its day isn't saved" } } : {}),
        deadlines: deadlinesInWords(c, todayISO, waiting, args.deadlineWithinDays),
        ...(undated.length > 0 ? { filedWithoutDay: undated } : {}),
        ...(cantFile ? { cantFileEta9089: cantFile } : canFile(c, todayISO)),
      };
      // An H-1B or H-2 case has no PERM stage: the one its row keeps would read as waiting on a prevailing wage.
      if (caseTypeOf(c) !== "green-card" && c.caseStatus !== "closed") {
        delete out.caseStatus;
        delete out.progressStatus;
        delete out.progressStatusOverride;
      }
      if (!("progressStatus" in out)) return { ...out, ...filed };
      const { progressStatus, underAudit } = shownProgress(c, todayISO);
      return { ...out, progressStatus, ...(underAudit ? { underAudit } : {}), ...filed };
    });

    return {
      cases: projectedCases,
      count: filteredCases.length,
      accountTruncated,
      ...whose,
    };
  },
});

