import { holdsWageRequest } from "@convex/lib/dolCaseNumber";
import { stationName } from "@/lib/greenCard/stationName";
import { roadShownOf, type OwnRoadCandidate } from "@convex/lib/ownRoad";
import { asylumNextStep, caseRoadView, stepAt, type RoadCase, type RoadViewStep } from "@/lib/caseRoadView";
import { programNoun, programOf } from "@/lib/flagCaseNumber";
import { reachedLine, shownStatus, type ReceiptFigures, type ReceiptWatchReading } from "@/lib/myReceipts";
import type { ReceiptVisits } from "@/lib/db/uscisSample";
import { easternDay } from "@/lib/time";
import { daysBetween, estimatePwdDay, i140PremiumCounts } from "@convex/lib/perm";
import { FILING_CHART, type AlertChart } from "@convex/lib/bulletinChartWords";
import { LINE_CATEGORY_SHORT, LINE_COUNTRY_SHORT } from "@convex/lib/bulletinLineNames";
import { DAILY_MOVES } from "@convex/lib/blockUpdate";
import { namedFollow } from "@convex/lib/followKinds";
import { formMonthWords } from "@convex/lib/monthAlerts";
import { longDate, monthYear } from "@convex/lib/months";
import type { CountryKey } from "@/lib/perm";
import { formatInt } from "@/lib/format";
import { formatMonthRange } from "@/lib/processing-times/i140ProcessingTimes";
import { windowText } from "@/lib/reportedSummary";
import { progressShare } from "@/lib/uscisSample";
import { postedStanding, reportedGroupOf, type EstimateCaseDates, type EstimateStep, type StepFiguresPayload } from "@/lib/caseStepEstimates";
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";
import type { NvcReading } from "@/lib/nvcTimes";
import type { EmployerMove } from "@/lib/employerStages";
import { entityKey } from "@convex/lib/entityKey";
import { employerWeekLines } from "@convex/lib/digestRoads";
import type { PlanAnswer } from "@/lib/planQuery";
import { receiptPageHref } from "@/lib/cases/publicLinks";
import { caseCompare, decisionOnCase, homeForecast, receiptCompare, type CompareContext, type HomeConsulate, type HomePlanFigures } from "./forecast";
import type { GreenCardHomeData, HomeAlert, HomeNextStep, HomeNumber, HomePeers, PeerStanding } from "./home";
import type { FinalActionReading } from "./pictures";
import { doNowOf, type DoNowCase } from "./doNow";
import type { StepInquiry } from "@/lib/caseInquiry";
import { caseNameOf, manyCases, type CaseName } from "@/lib/myCase/whose";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";

/**
 * "Your green card" from what an account holds: its saved cases (the road comes from the person's own road, mainCaseOf), its
 * USCIS receipts with the figures /api/my-receipts gives, and what it follows. Pure, so the stories' sample people
 * and a real account go through one rule. A part with nothing real to say is left empty and the page hides it.
 */

/** A saved case as the app's list returns it, with the fields the home reads. */
export interface HomeCaseInput extends RoadCase {
  _id: string;
  employerName?: string | null;
  isSample?: boolean;
  caseNumber?: string | null;
  pwdCaseNumber?: string | null;
  liveStatus?: string | null;
  /** The day DOL's record says the watched number was filed. */
  dolFiledOn?: string | null;
  liveStatusSeenAt?: number | null;
  watchEnabled?: boolean | null;
  /** This month's Final Action reading, put on the case with `visaCurrent` (src/lib/visaAvailability.ts withVisaCurrent). */
  visaFinalAction?: FinalActionReading | null;
  /** The day an I-485 for it can go in (today, or the 1st of a month to come), read with `visaFinalAction`. */
  i485OpensOn?: string | null;
}

/** A receipt the account holds or follows (caseReceipts.mine), with its alert's last reading when watched. */
export interface HomeReceiptInput {
  receipt: string;
  form: string;
  watch: (ReceiptWatchReading & { state: string }) | null;
  /** The saved case that holds it and the field it's in, so its days count from the case's own dates. */
  caseId?: string;
  field?: string;
}

export interface HomeInput {
  cases: readonly HomeCaseInput[];
  receipts: readonly HomeReceiptInput[];
  figures: Readonly<Record<string, ReceiptFigures>>;
  alerts: readonly HomeAlert[];
  /**
   * The account's DOL case follows (emailPrefs.mine) and whether its case updates are emailed (the profile's email and
   * status-update switches): what a case number's "You get an email" line reads. Left out, the case's watch alone says.
   */
  caseMail?: { follows: HomeFollowState["caseAlerts"]; statusEmails?: boolean };
  /** USCIS's posted times for the I-485 and the work permit (useStepFigures), for the windows and each number's usual. */
  stepFigures?: StepFiguresPayload | null;
  /** This week's employer-wide moves from the daily sweep (src/lib/employerStages.ts employerMoves). */
  employerMoves?: readonly EmployerMove[] | null;
  /** Whether each pending USCIS step on the road can be asked about yet (useCaseInquiries), for "To do now". */
  inquiries?: readonly StepInquiry[];
  /**
   * The case page's estimate corpus (getAppCaseCorpus), for the PERM or wage request's own estimate and its place in
   * DOL's line. Left out, the home says nothing of DOL's line; null, it says the line couldn't be read.
   */
  corpus?: AppCaseCorpus | null;
  /** The green card planner's figures (getPlanReading), for every step ahead and each DOL number's usual. */
  plan?: HomePlanFigures | null;
  /** The people ahead of the case's priority date in its line (/api/plan, the green card line's model). */
  line?: PlanAnswer["line"] | null;
  /** The case's consulate's scheduling, when a consular case keeps its post and its documentarily complete day. */
  consulate?: HomeConsulate | null;
  /** The National Visa Center's weekly dates, when the case is waiting on it (src/lib/nvcOwnDay.ts). */
  nvc?: readonly NvcReading[] | null;
  /** Each receipt's road, every status the sample saw it hold (/api/my-receipts' `roads`). */
  roads?: Readonly<Record<string, ReceiptVisits>>;
  firstName?: string | null;
  /**
   * Every case the account holds, the roads with no green card and the H-1B among them: which case each line is for
   * (src/lib/myCase/whose.ts), and the case a receipt is on. `cases` when left out.
   */
  allCases?: readonly HomeCaseInput[];
  /** Today, "YYYY-MM-DD" Eastern. */
  /** The case came without its personal-only facts (ForecastInput.partial). */
  partial?: boolean;
  today: string;
}


/** The case field a receipt's form sits in, for a receipts-only account's road. */
const FORM_FIELD: Record<string, string> = {
  "I-130": "i130ReceiptNumber",
  "I-140": "i140ReceiptNumber",
  "I-485": "i485ReceiptNumber",
  "I-765": "eadReceiptNumber",
  "I-131": "apReceiptNumber",
};

/**
 * A receipt's newest reading on the case field that holds it, for the road: an approval read there decides its step
 * (caseRoadView's rule). The reading is the newer of the receipt's alert and our daily sample (shownStatus).
 */
function readingsOn<T extends Record<string, unknown>>(
  c: T,
  held: readonly { receipt: string; field: string; r: HomeReceiptInput }[],
  figures: Readonly<Record<string, ReceiptFigures>>,
): T {
  const checks: Record<string, unknown> = { ...((c.receiptChecks as Record<string, unknown> | undefined) ?? {}) };
  let read = false;
  for (const { receipt, field, r } of held) {
    const shown = shownStatus(r.watch, figures[receipt]?.seen ?? null);
    if (!shown) continue;
    checks[field] = { ...((checks[field] as object | undefined) ?? {}), receipt, status: shown.status, group: shown.grp };
    read = true;
  }
  return read ? { ...c, receiptChecks: checks } : c;
}

/** A road for an account with receipts but no saved case: each receipt on its form's step, its newest reading with it. */
function receiptsRoad(receipts: readonly HomeReceiptInput[], figures: Readonly<Record<string, ReceiptFigures>>): RoadViewStep[] {
  const held = receipts.flatMap((r) => (FORM_FIELD[r.form] ? [{ receipt: r.receipt, field: FORM_FIELD[r.form]!, r }] : []));
  if (held.length === 0) return [];
  const family = receipts.some((r) => r.form === "I-130") && !receipts.some((r) => r.form === "I-140");
  const c: Record<string, unknown> = { caseStatus: "pwd", caseBasis: family ? "family" : "employment" };
  for (const h of held) c[h.field] ??= h.receipt;
  return caseRoadView(readingsOn(c, held, figures) as unknown as RoadCase);
}

/** The main case with the newest reading of each receipt it holds (readingsOn). */
function withReceiptReadings(c: HomeCaseInput, receipts: readonly HomeReceiptInput[], figures: Readonly<Record<string, ReceiptFigures>>): HomeCaseInput {
  const held = receipts.flatMap((r) => (r.caseId === c._id && r.field ? [{ receipt: r.receipt, field: r.field, r }] : []));
  return held.length > 0 ? readingsOn(c, held, figures) : c;
}

/** The step in the page's first sentence: "You're at the I-140". */
function inSentence(step: RoadViewStep): string {
  if (step.id === "visa") return "the visa availability step";
  if (step.id === "recruitment") return "recruitment";
  if (step.id === "card") return "your card";
  if (step.id === "consular") return "the consulate";
  if (step.id === "pwd") return "the wage request";
  return step.id === "perm" ? "PERM" : `the ${step.name}`;
}

const TINT_OF_DOL: [RegExp, string][] = [
  [/certified/i, "approved"],
  [/denied/i, "denied"],
  [/withdrawn/i, "withdrawn"],
];

/**
 * Whether a DOL number on a case emails its changes: its own follow (on once confirmed, pending before), else the case's
 * watch when the account emails case updates. A number whose follow was turned off said "You get an email" (Dec 20 2026).
 */
function caseNumberAlert(c: HomeCaseInput, number: string, mail: HomeInput["caseMail"]): HomeNumber["alert"] {
  const key = number.trim().toUpperCase();
  const follow = mail?.follows.find((a) => a.active && a.caseNumber.trim().toUpperCase() === key);
  if (follow) return follow.confirmed ? "on" : "pending";
  return c.watchEnabled !== false && mail?.statusEmails !== false ? "on" : "off";
}

function caseNumbers(c: HomeCaseInput, ctx: CompareContext, mail?: HomeInput["caseMail"]): HomeNumber[] {
  const out: HomeNumber[] = [];
  const grp = c.liveStatus ? (TINT_OF_DOL.find(([re]) => re.test(c.liveStatus!))?.[1] ?? "waiting") : null;
  const since = typeof c.liveStatusSeenAt === "number" ? easternDay(c.liveStatusSeenAt) : null;
  // Until the PERM is filed the watch follows the wage request, so DOL's status is the wage request's.
  const onWage = holdsWageRequest(c);
  const wage = c.pwdCaseNumber || (onWage ? c.caseNumber : null);
  if (wage) {
    out.push({ key: `${c._id}:pwd`, kind: "case", form: "Wage request", number: wage, status: onWage ? (c.liveStatus ?? null) : null, grp: onWage ? grp : null, since: onWage ? since : null, insight: null, alert: caseNumberAlert(c, wage, mail), href: `/cases/${c._id}`, caseId: c._id, ...caseCompare(c, "pwd", ctx) });
  }
  if (c.caseNumber && !onWage) {
    out.push({ key: `${c._id}:perm`, kind: "case", form: "PERM", number: c.caseNumber, status: c.liveStatus ?? null, grp, since, insight: null, alert: caseNumberAlert(c, c.caseNumber, mail), href: `/cases/${c._id}`, caseId: c._id, ...caseCompare(c, "perm", ctx) });
  }
  return out;
}

/** A case that's a green card road: never the sample, an H-1B or H-2, or a road with no green card at its end. */
function greenCardRoadCase(c: HomeCaseInput): boolean {
  return c.isSample !== true && (c.caseType ?? "green-card") === "green-card" && c.ownVisa !== true && !hasNoGreenCard(c);
}

function receiptNumber(
  r: HomeReceiptInput,
  f: ReceiptFigures | undefined,
  road: ReceiptVisits | null,
  ctx: CompareContext,
  /** The saved case that holds it, among every case the account holds; null for a receipt only followed. */
  holder: HomeCaseInput | null,
): HomeNumber {
  const shown = shownStatus(r.watch, f?.seen ?? null);
  const state = r.watch?.state;
  // With no reading of the number yet, a decision the person's own case already holds is its status.
  const said = shown ? null : decisionOnCase(holder, r.field);
  const decided = (!!shown && DECIDED_GROUPS.has(shown.grp)) || said !== null;
  // A receipt on a case that isn't a green card road (a TPS or OPT work permit, an O-1's petition) is never set against
  // a green card step's usual time: a TPS work permit isn't one filed with an I-485.
  const timed = !holder || greenCardRoadCase(holder);
  return {
    key: r.receipt,
    kind: "receipt",
    form: r.form,
    number: r.receipt,
    status: shown?.status ?? (said ? (said.grp === "approved" ? "Approved" : "Denied") : null),
    grp: shown?.grp ?? said?.grp ?? null,
    since: shown?.sinceDay ?? said?.day ?? null,
    insight: f?.reached ? reachedLine(f.reached) : null,
    block: f?.block ? { id: f.block.block, form: f.block.form, mix: f.block.mix } : null,
    road,
    alert: state === "on" ? "on" : state === "pending" ? "pending" : "off",
    href: receiptPageHref(r.receipt) ?? "/uscis-case-status",
    caseId: r.caseId ?? null,
    ...(timed
      ? receiptCompare({ form: f?.form && f.form !== "USCIS" ? f.form : r.form, field: r.field, caseCase: holder }, f?.coverage?.received ?? null, decided, ctx)
      : null),
  };
}

/** Which receipt "People like you" speaks for: the I-485 first, then its work permit and travel document, then the I-140. */
const PEER_RANK: Record<string, number> = { "I-485": 4, "I-765": 3, "I-131": 3, "I-140": 2, "I-360": 2, "I-526": 2, "I-130": 1 };
const DECIDED_GROUPS: ReadonlySet<string> = new Set(["approved", "denied", "withdrawn", "closed", "revoked", "rejected"]);

/**
 * Where the person's own case stands in its group, after the group's decided share: still waiting, or decided. Only an
 * approval is "ahead of" the ones still waiting; a denial or a withdrawal is among the decided and nothing more. A
 * waiting case in a group the count has wholly decided is "still waiting" (the count can lag the person's own record).
 */
function yoursClause(standing: PeerStanding | null, waiting: number, counted: number): string {
  if (standing === null) return "";
  if (standing === "waiting") return waiting > 0 ? ` Yours is among the ${progressShare(waiting, counted)} still waiting.` : " Yours is still waiting.";
  if (standing === "ahead" && waiting > 0) return ` Yours is among them, ahead of the ${progressShare(waiting, counted)} still waiting.`;
  return " Yours is among them.";
}

const standingOfGroup = (grp: string): PeerStanding => (grp === "approved" ? "ahead" : DECIDED_GROUPS.has(grp) ? "decided" : "waiting");

/** The road step a receipt's form is on. */
const FORM_STEP: Record<string, string> = { "I-130": "i130", "I-140": "i140", "I-360": "i140", "I-526": "i140", "I-485": "i485", "I-765": "i485", "I-131": "i485" };

/**
 * The cases like the person's: those filed online the same month as their furthest receipt, and the share USCIS has
 * decided (our own daily count, src/lib/myReceipts.ts `cohort`), with where their own receipt stands among them.
 * On the person's own road the group follows the step the case is on: only a receipt of a step under way speaks for
 * it, and the PERM month only while the PERM is under way, never an earlier step's group once the case has moved on
 * (Dec 14 2026: an I-140 filed, and the home still placed the person among their PERM month).
 */
function peersFrom(
  receipts: readonly HomeReceiptInput[],
  figures: Readonly<Record<string, ReceiptFigures>>,
  main: { c: HomeCaseInput; road: RoadViewStep[] } | null,
  corpus: AppCaseCorpus | null,
): HomePeers | null {
  // The steps the case is on: each under way, or the one a denial stopped it at.
  const underWay = main ? new Set<string>(main.road.filter((s) => s.state === "now" || s.state === "stopped").map((s) => s.id)) : null;
  const placed = receipts
    .map((r) => ({ r, f: figures[r.receipt] }))
    .filter((x): x is { r: HomeReceiptInput; f: ReceiptFigures & { cohort: NonNullable<ReceiptFigures["cohort"]> } } => !!x.f?.cohort)
    .filter((x) => !underWay || underWay.has(FORM_STEP[x.r.form] ?? ""));
  if (placed.length === 0) return main && underWay?.has("perm") ? permPeers(main.c, main.road, corpus) : null;
  const pick = placed.reduce((a, b) => ((PEER_RANK[b.r.form] ?? 0) > (PEER_RANK[a.r.form] ?? 0) ? b : a));
  const c = pick.f.cohort;
  // The month is counted for the form USCIS's record names (an I-526E on an EB-5 case), so the line says that one.
  const form = pick.f.form && pick.f.form !== "USCIS" ? pick.f.form : pick.r.form;
  const month = monthYear(c.month) ?? c.month;
  const shown = shownStatus(pick.r.watch, pick.f.seen);
  const standing = shown ? standingOfGroup(shown.grp) : null;
  return {
    line: `${progressShare(c.decided, c.counted)} of the ${form}s filed online in ${month} are decided.${yoursClause(standing, 1 - c.decided, c.counted)}`,
    share: c.decided,
    standing,
    rows: [
      {
        kind: "measured",
        text: c.full
          ? `Every one of the ${formatInt(c.counted)} cases filed that month, in our large sample of USCIS receipts.`
          : `A random ${formatInt(c.counted)} of the cases filed that month, from our large sample of USCIS receipts.`,
      },
    ],
    source: "Our large sample of USCIS receipts",
    href: `/uscis-processing-times/${form.toLowerCase()}`,
  };
}

/**
 * The person's PERM application among the applications filed the same month, from our daily read of DOL's case
 * records (the corpus's `backlog`, the same counts /perm-queue shows). Where theirs stands comes from DOL's status
 * for their case when we have it, else from the road: certified is ahead, denied or withdrawn is decided.
 */
function permPeers(c: HomeCaseInput, road: readonly RoadViewStep[], corpus: AppCaseCorpus | null): HomePeers | null {
  const filed = c.eta9089FilingDate;
  if (typeof filed !== "string" || filed.length < 7 || !corpus?.backlog) return null;
  const m = corpus.backlog.find((b) => b.month === filed.slice(0, 7));
  if (!m || m.total <= 0) return null;
  const perm = road.find((s) => s.id === "perm");
  const grp = c.liveStatus ? (TINT_OF_DOL.find(([re]) => re.test(c.liveStatus!))?.[1] ?? "waiting") : null;
  const standing: PeerStanding | null = grp
    ? standingOfGroup(grp)
    : perm?.state === "done"
      ? "ahead"
      : perm?.state === "stopped"
        ? "decided"
        : perm
          ? "waiting"
          : null;
  const share = m.decided / m.total;
  return {
    line: `${progressShare(share, m.total)} of the PERM applications filed in ${monthYear(m.month) ?? m.month} are decided.${yoursClause(standing, m.pending / m.total, m.total)}`,
    share,
    standing,
    rows: [{ kind: "measured", text: `DOL's case records: ${formatInt(m.total)} PERM applications filed that month.` }],
    source: "DOL's case records",
    href: "/perm-queue",
  };
}

/**
 * The employer on the person's road, when DOL moved its cases this week: the same lines the Monday email carries,
 * matched by the one employer rule (entityKey: any spelling of the same employer). Null with no move, so nothing shows.
 */
function employerWeek(c: HomeCaseInput, moves: readonly EmployerMove[] | null, today: string): GreenCardHomeData["employer"] {
  const name = typeof c.employerName === "string" ? c.employerName.trim() : "";
  if (!name || !moves?.length) return null;
  const key = entityKey(name);
  const own = moves.filter((m) => entityKey(m.name) === key);
  const lines = employerWeekLines(own, today);
  if (!lines.length) return null;
  const slug = own.find((m) => m.slug)?.slug ?? null;
  return { name: own[0]!.name, href: slug ? `/perm-employers/${slug}` : null, lines };
}

/**
 * A pending wage request among the others DOL still has: the requests filed before it (estimatePwdDay's count, from our
 * daily read of DOL's queue by filing day). DOL works them in the order they came in, so this is the person's place.
 */
function pwdPeers(c: HomeCaseInput, corpus: AppCaseCorpus | null, today: string): HomePeers | null {
  const filed = (c as { pwdFilingDate?: unknown }).pwdFilingDate;
  const decided = (c as { pwdDeterminationDate?: unknown }).pwdDeterminationDate;
  const data = corpus?.pwdDay;
  if (typeof filed !== "string" || decided || !data) return null;
  const e = estimatePwdDay({ filingDate: filed, today, queue: data.queue, measuredRange: data.measuredRange });
  if (e.kind !== "estimate") return null;
  const inProcess = data.queue.byDay.reduce((a, [, n]) => a + n, 0);
  return {
    line:
      e.requestsAhead > 0
        ? `${formatInt(e.requestsAhead)} wage requests filed before yours are still waiting at DOL, which works them in the order they came in.`
        : "Yours is among the oldest wage requests DOL still has, which it works in the order they came in.",
    share: null,
    standing: "waiting",
    rows: [{ kind: "measured", text: `DOL's wage request queue: ${formatInt(inProcess)} requests in process.` }],
    source: "DOL's wage request queue",
    href: "/tools/pwd-calculator",
  };
}

/**
 * With no receipt month or PERM month to place the case in, the step it's on among the people who reported the same
 * step (scripts/lib_reported_summary.py): the I-140 in its own lane, a family road's I-130 among everyone who reported
 * one, the I-485 at its field office when the office has enough people, else everyone's. The days so far against the days half and three in four took; a reported step counts
 * only people whose step ended, so the line says "were decided by", never a share of everyone waiting.
 */
function reportedPeers(c: HomeCaseInput, step: RoadViewStep, days: number, figures: StepFiguresPayload | null): HomePeers | null {
  if (!figures || days < 0) return null;
  const pick = step.id === "i140" || step.id === "i130" || step.id === "i485" ? reportedGroupOf(step.id, figures, c as unknown as EstimateCaseDates) : null;
  const r = pick?.step;
  if (!pick || !r || r.median === null) return null;
  const quarter = r.p75 !== null ? ` and three in four by day ${formatInt(r.p75)}` : "";
  return {
    // "Counted from filing" names this group apart from the step's estimate, which an office can count from the
    // interview over other people (two counts at one office read as one group, Dec 15 2026).
    line: `Yours is at day ${formatInt(days)}. Of ${formatInt(r.n)} people's reported ${pick.who}, counted from filing, half were decided by day ${formatInt(r.median)}${quarter}.`,
    share: null,
    standing: "waiting",
    // The same figures the sentence reads, drawn: only with both ends of the middle half.
    ...(r.p25 !== null && r.p75 !== null ? { spread: { p25: r.p25, median: r.median, p75: r.p75, days, ...(r.bins ? { bins: r.bins } : {}) } } : {}),
    // Under its "People's reports" label the row adds only what the sentence above doesn't say: when they were decided.
    rows: [{ kind: "community", text: `Decided in ${windowText(r.windowDays)}.` }],
    source: "People's reports",
    href: "/green-card-timelines",
  };
}

/** The form USCIS is deciding at each step, for its posted time. A step of the road after the decision has none. */
const POSTED_STEP: Readonly<Record<string, EstimateStep>> = {
  i130: "i130", i140: "i140", i485: "i485",
  tpsBiometrics: "i821", tpsDecision: "i821", tpsWorkPermit: "tpsEad",
  dacaBiometrics: "i821d", dacaDecision: "i821d", dacaWorkPermit: "dacaEad",
  n400Biometrics: "n400", n400Interview: "n400", n400Decision: "n400",
  i751Biometrics: "i751", i751Interview: "i751", i751Decision: "i751",
  o1Decision: "o1", optDecision: "opt", h4Decision: "h4", h4StayDecision: "h4Stay", k1Decision: "k1", k1GreenCard: "i485",
};

/**
 * With too few people's reports to compare a case with (an EB-1 or EB-5 petition, a thin lane, a naturalization), the
 * time USCIS posts for the case's own form and category, named as USCIS's: every pending filing gets an answer. Not for
 * a premium petition, which its own clock dates.
 */
function postedPeers(c: HomeCaseInput, step: RoadViewStep, figures: StepFiguresPayload | null, today: string): HomePeers | null {
  const premium = c as { i140PremiumProcessing?: unknown; ebCategory?: unknown; o1Premium?: unknown };
  if ((step.id === "i140" && i140PremiumCounts(premium)) || (step.id === "o1Decision" && premium.o1Premium === "yes")) return null;
  const posted = POSTED_STEP[step.id];
  const at = figures && posted ? postedStanding(posted, figures, c as unknown as EstimateCaseDates, today) : null;
  if (!at) return null;
  const { min, max, where, postedOn } = at.time;
  const time = `${formatMonthRange(min, max)} or less${min === max ? "" : ", by the office"}`;
  return {
    line: `Yours is at day ${formatInt(at.days)}. USCIS posts its own time for cases like it: 80% of the ones it finished took ${time}.`,
    share: null,
    standing: "waiting",
    rows: [{ kind: "official", text: `Posted ${longDate(postedOn) ?? postedOn} (${where}).` }],
    source: "USCIS's processing times page",
    href: "/uscis-processing-times",
  };
}

/**
 * The account's own road (roadShownOf, the one rule every page uses): the case the home's road, its windows and its
 * place in line are read from. Null for an account with no case of its own (receipts alone, only the sample, or only
 * a family member's cases).
 */
export function mainCaseOf(cases: readonly HomeCaseInput[]): HomeCaseInput | null {
  return roadShownOf(cases.filter((c) => !c.isSample) as unknown as readonly (HomeCaseInput & OwnRoadCandidate)[]);
}


/**
 * The home. An account that holds nothing of its own but the sample case setup gives it gets the sample's road, marked
 * as a sample, so a new account opens on its green card home rather than on nothing: the sample's made-up numbers are
 * never listed as the person's, its steps carry no estimate (its dates aren't the person's), and what the account
 * follows is its own either way. A real case's steps are dated by `homeForecast` (src/lib/greenCard/forecast.ts).
 */
export function buildGreenCardHome(input: HomeInput): GreenCardHomeData | null {
  // Which case each line is for, among every case the account holds (src/lib/myCase/whose.ts).
  const every = input.allCases ?? input.cases;
  const many = manyCases(every);
  const holderOf = (id: string | undefined) => (id ? (every.find((c) => c._id === id) ?? input.cases.find((c) => c._id === id) ?? null) : null);
  const nameOf = (c: HomeCaseInput | null) => (many && c ? caseNameOf(c, every) : null);
  // A receipt kept on the sample case is never the person's: it's listed nowhere and places nothing.
  const receipts = input.receipts.filter((r) => holderOf(r.caseId)?.isSample !== true);
  // The green card road only: an H-1B or H-2 case (the person's own H-1B among them) is never a green card step.
  const own = input.cases.filter((c) => !c.isSample && (c.caseType ?? "green-card") === "green-card");
  const sample = own.length === 0 && receipts.length === 0 ? input.cases.find((c) => c.isSample) ?? null : null;
  if (own.length === 0 && receipts.length === 0 && !sample) return null;
  // The person's own road by the one rule (mainCaseOf); the sample's, for an account holding nothing else.
  // The main case carries its own receipts' newest readings: an approval read there ticks its step.
  const chosen = sample ?? (mainCaseOf(own) ? withReceiptReadings(mainCaseOf(own)!, receipts, input.figures) : null);
  const main = chosen ? { c: chosen, road: caseRoadView(chosen) } : null;
  // What speaks for the road: with a case of the person's own, its own receipts, and a receipt on no case only while
  // that case is the only one the account holds; with none, only receipts on no case. A receipt on a spouse's, a
  // child's or another road's case is that case's, never this road's.
  const speaking = receipts.filter((r) =>
    main && !sample ? r.caseId === main.c._id || (!r.caseId && !many) : !r.caseId,
  );
  const road = main?.road ?? receiptsRoad(speaking, input.figures);
  const nowStep = stepAt(road);
  const days = nowStep?.started ? daysBetween(nowStep.started, input.today) : null;
  const stepFigures = input.stepFigures ?? null;
  const ctx: CompareContext = { plan: input.plan, stepFigures, today: input.today };
  const forecast =
    main && !sample
      ? homeForecast({ main: main.c, road, corpus: input.corpus, plan: input.plan, stepFigures, line: input.line, consulate: input.consulate, nvc: input.nvc, partial: input.partial, today: input.today })
      : null;
  // A road stopped by a denial goes no further until the denial is undone: no step after it is next, dated or not.
  const stopped = road.some((s) => s.state === "stopped");
  const labelsOnly = road.filter((s) => s.state === "ahead").slice(0, 3).map((s): HomeNextStep => ({ label: stationName(s), window: null }));
  // An undecided asylum claim's own next step comes before the I-485, which can't be filed until it's granted.
  const asylumNext = main ? asylumNextStep(main.c, input.today) : null;
  const ahead = [...(asylumNext ? [{ label: asylumNext, window: null }] : []), ...(forecast?.next ?? labelsOnly)].slice(0, 3);
  // Each number says which case it's on when the account holds more than one; a receipt only followed says nothing.
  const numbers = sample
    ? []
    : [
        ...own.flatMap((c) => caseNumbers(c, ctx, input.caseMail).map((n) => withWhose(n, nameOf(c)))),
        ...receipts.map((r) => {
          const holder = holderOf(r.caseId);
          return withWhose(receiptNumber(r, input.figures[r.receipt], input.roads?.[r.receipt] ?? null, ctx, holder), nameOf(holder));
        }),
      ];
  // A saved case's own DOL emails are alerts too, though no follow was started for them. Said only once the account's
  // email settings are read.
  const watched = numbers.filter((n) => input.caseMail && n.kind === "case" && n.alert === "on" && !input.alerts.some((a) => a.label.endsWith(` ${n.number}`)));
  return {
    firstName: input.firstName ?? null,
    now: { stepName: nowStep ? inSentence(nowStep) : "the end of the road", days: days !== null && days >= 0 ? days : null },
    road,
    numbers,
    peers:
      peersFrom(speaking, input.figures, sample ? null : main, input.corpus ?? null) ??
      (main && !sample && nowStep?.id === "pwd" ? pwdPeers(main.c, input.corpus ?? null, input.today) : null) ??
      (main && !sample && nowStep && days !== null ? reportedPeers(main.c, nowStep, days, stepFigures) : null) ??
      (main && !sample && nowStep ? postedPeers(main.c, nowStep, stepFigures, input.today) : null),
    next: stopped ? [] : ahead,
    employer: main && !sample ? employerWeek(main.c, input.employerMoves ?? null, input.today) : null,
    doNow: main && !sample ? doNowOf(main.c as unknown as DoNowCase, input.today, input.inquiries ?? [], nowStep?.id === "visa" || nowStep?.id === "i485", forecast?.datesClash ?? null) : null,
    alerts: [...watched.map((n) => alertOf(dolCaseLabel(n.number), true)), ...input.alerts],
    sample: sample !== null,
    nowLine: forecast?.nowLine ?? null,
    nowWindow: forecast?.nowWindow ? { ...forecast.nowWindow, today: input.today } : null,
    nvc: forecast?.nvc ?? null,
    places: forecast?.places ?? [],
    whose: main && !sample ? nameOf(main.c) : null,
  };
}

/** A number with the case it's on, when that's to be said. */
function withWhose(n: HomeNumber, whose: CaseName | null): HomeNumber {
  return whose ? { ...n, whose } : n;
}

/** The account's follows (emailPrefs.mine), the fields the home reads. */
export interface HomeFollowState {
  caseAlerts: readonly { caseNumber: string; confirmed: boolean; active: boolean }[];
  uscisAlerts: readonly { receipt: string; confirmed: boolean; active: boolean }[];
  queueAlerts: readonly { filingMonth: string; confirmed: boolean; active: boolean }[];
  bulletinAlerts: readonly { category: string; country: string; chart?: AlertChart; confirmed: boolean; active: boolean }[];
  employerAlerts: readonly { slug?: string; employerName: string; confirmed: boolean; active: boolean }[];
  blockAlerts: readonly { block: string; confirmed: boolean; active: boolean }[];
  monthAlerts?: readonly { form: string; month: string; confirmed: boolean; active: boolean }[];
  postedAlerts?: readonly { what: string; confirmed: boolean; active: boolean }[];
  policyAlerts?: readonly { what: string; confirmed: boolean; active: boolean }[];
}

/** An alert by email, changed in Settings. */
const alertOf = (label: string, confirmed: boolean): HomeAlert => ({ label, email: confirmed, phone: false, telegram: false, href: "/settings?tab=notifications" });

/** A DOL number named by its kind ("PERM case G-…"): I-200 numbers are the H-1B's own LCAs, the other I-prefixes stay "LCA". */
function dolCaseLabel(caseNumber: string): string {
  const noun = /^I-200-/.test(caseNumber) ? "H-1B LCA" : programNoun(programOf(caseNumber));
  return `${noun.charAt(0).toUpperCase()}${noun.slice(1)} ${caseNumber}`;
}

/**
 * Everything the account follows, named by what it follows, in the road's order. The follows record email only, so
 * that's the one channel each says; a follow waiting on its confirming click says no channel yet.
 */
export function homeAlertsFrom(state: HomeFollowState | null | undefined): HomeAlert[] {
  if (!state) return [];
  const one = alertOf;
  return [
    ...state.caseAlerts.filter((a) => a.active).map((a) => one(dolCaseLabel(a.caseNumber), a.confirmed)),
    ...state.uscisAlerts.filter((a) => a.active).map((a) => one(`Receipt ${a.receipt}`, a.confirmed)),
    ...state.queueAlerts
      .filter((a) => a.active)
      .map((a) => one(`DOL's line for cases filed in ${monthYear(a.filingMonth) ?? a.filingMonth}`, a.confirmed)),
    ...state.bulletinAlerts
      .filter((a) => a.active)
      .map((a) =>
        one(
          `Visa bulletin, ${LINE_CATEGORY_SHORT[a.category] ?? a.category} for ${LINE_COUNTRY_SHORT[a.country as CountryKey] ?? a.country}${a.chart === FILING_CHART ? ", dates for filing" : ""}`,
          a.confirmed,
        ),
      ),
    ...state.employerAlerts.filter((a) => a.active).map((a) => one(namedFollow(a.slug ?? "", a.employerName) ?? a.employerName, a.confirmed)),
    ...state.blockAlerts.filter((a) => a.active).map((a) => one(a.block === DAILY_MOVES ? "Receipt blocks that moved, daily" : `Receipt block ${a.block}`, a.confirmed)),
    ...(state.monthAlerts ?? []).filter((a) => a.active).map((a) => one(formMonthWords(a.form, a.month), a.confirmed)),
    ...(state.postedAlerts ?? []).filter((a) => a.active).map((a) => one(`USCIS's posted time for ${a.what}`, a.confirmed)),
    ...(state.policyAlerts ?? []).filter((a) => a.active).map((a) => one(a.what.charAt(0).toUpperCase() + a.what.slice(1), a.confirmed)),
  ];
}
