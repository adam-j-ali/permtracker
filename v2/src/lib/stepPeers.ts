/**
 * One step of a person's road beside the people who went through the same step: how long it took them, whether that's
 * fast, and who they are. For a step that's finished, the people who finished it around the same time; for the one under
 * way, the people finishing it now; for one ahead, how long it's taking now.
 *
 * The people are the closest match that has enough of them (PEER_FLOOR, held where they're counted): the same field
 * office and category, then the office, the category, and everyone, with a country that has its own visa bulletin line
 * first for someone in that line. DOL's two steps read every case DOL decided, and recruitment reads the days those
 * cases' own forms give for it, by worksite state (scripts/build_recruitment.py); USCIS's read the listed timelines
 * (scripts/lib_step_peers.py) and, for the 15-day premium I-140, our count of premium approvals. The browser does the
 * matching, so no date, category or country leaves the page.
 */
import { addDaysToISO, leadingDayOrNull } from "@convex/lib/dateValidation";
import { formatShareOf } from "@convex/lib/format";
import { longDate, monthYear } from "@convex/lib/months";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import { bulletinCountryOf, chargeabilityOf, petitionFormOf } from "@convex/lib/perm/greenCard";
import { businessDaysLeft, i140PremiumCounts } from "@convex/lib/perm/calculators/premiumClock";
import { filingShut } from "@convex/lib/perm/recruitment/filingShut";
import { recruitmentBegan } from "@convex/lib/road/recruitmentDays";
import { daysBetween } from "@convex/lib/time";

import type { AppCaseCorpus } from "./db/appCaseCorpus";
import { figuresForCase, REPORTED_MIN_PEOPLE, reportsAgree, type EstimateCaseDates, type SampleMonthFigure, type StepFiguresPayload } from "./caseStepEstimates";
import { postNameFromSlug } from "./consular/postName";
import { formatInt } from "./format";
import { FILED_WITH_WORDS, type FiledWith } from "./i485FiledWith";
import { I485_KINDS_LINE, mixesKinds } from "./i485Kinds";
import { peerHistogram, type PeerHistogram } from "./greenCard/pictures";
import type { StepWindow } from "./greenCard/window";
import { officeByCode } from "./uscisOffices";
import { stateInWords } from "./usStateNames";

/** The shares each group's days are kept at, in hundredths: scripts/lib_step_peers.py MARKS. */
export const MARKS = [10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90] as const;
/** [people, the days at each of MARKS, the bars as [width, ...people]]. */
export type PeerCell = readonly [n: number, days: readonly number[], bars?: readonly number[]];
type Cells = Readonly<Record<string, PeerCell>>;

/** One DOL step (scripts/build_wait_trends.py step_waits): by the month filed, once that month has finished, and by the month decided. */
export interface DolWaits {
  through: string;
  filed: Cells;
  decided: Cells;
  now: { m: string; bars: readonly number[] } | null;
}

/** The days from the first recruitment step to filing (scripts/build_recruitment.py waits_doc), for the newest months DOL has nearly finished deciding. */
export interface RecruitmentWaits {
  /** The first and last month recruiting began, "YYYY-MM". */
  from: string;
  to: string;
  /** By worksite state's two letters, each with enough cases, and "" for the whole country. */
  groups: Readonly<Record<string, { cell: PeerCell; certified: number; denied: number }>>;
}

export interface StepPeersPayload {
  /** The day the timelines were counted. */
  today: string | null;
  steps: Readonly<Record<string, Readonly<Record<string, Cells>>>>;
  dol: { perm: DolWaits; pwd: DolWaits } | null;
  /** Null until a build has written it. An answer kept from before this had none. */
  recruitment?: RecruitmentWaits | null;
  /** The 15-business-day premium I-140's newest weeks, in business days. */
  premium: { cell: PeerCell; from: string; to: string } | null;
}

/** A step, or a day on the way to the green card, that can be set beside other people's. */
export type PeerStep = "pwd" | "recruitment" | "perm" | "petition" | "adjustment" | "consulate" | "card" | "biometrics" | "ead" | "ap" | "interview";

export type PeerCase = EstimateCaseDates & {
  pwdFilingDate?: string | null;
  pwdDeterminationDate?: string | null;
  eta9089FilingDate?: string | null;
  eta9089CertificationDate?: string | null;
  eta9089DenialDate?: string | null;
  countryOfBirth?: string | null;
  chargeabilityCountry?: string | null;
  consularPost?: string | null;
  nvcDocumentarilyCompleteDate?: string | null;
  consularInterviewDate?: string | null;
  jobOrderState?: string | null;
};

export type StepWhen = "done" | "now" | "ahead";

export interface StepComparison {
  when: StepWhen;
  /** Who it's beside: "people whose I-485 was approved at San Fernando Valley". */
  who: string;
  /** When they finished, or filed: "in October to December 2026". */
  time: string;
  n: number;
  source: "dol" | "reports" | "sample";
  unit: "day" | "business day";
  /** What the days are counted between, where that isn't the step's own first and last day. */
  counted: string | null;
  /**
   * The person's days on one bar with these people's middle half (WindowBar), where somebody picks the day the step
   * ends (the employer files the PERM): nothing is quick, slow or late there. Null for every other step.
   */
  bar: (StepWindow & { started: string }) | null;
  /** How the same cases ended, where the group says. */
  outcome?: string;
  /** Days a tenth, a quarter, half, three quarters and nine tenths of them took or fewer. */
  p10: number;
  p25: number;
  median: number;
  p75: number;
  p90: number;
  /** Everyone's days as bars with the person's own marked; only for the step under way. */
  bars: PeerHistogram | null;
  /** The person's own days; null for a step still ahead. */
  you: {
    days: number;
    /** By the middle half: quicker than it, inside it or slower. */
    pace: "quick" | "usual" | "slow";
    /** Of ten people, at least this many took longer (`side` "longer") or fewer days ("shorter"); null near the middle. */
    tenths: { of10: number; side: "longer" | "shorter" } | null;
    /** The person's days less the typical ones. */
    gap: number;
  } | null;
}

const either = (a: unknown, b: unknown): string | null => leadingDayOrNull(a) ?? leadingDayOrNull(b);

/** What a step counts between on this case, and which people it's set beside. */
interface Track {
  from: string | null;
  to: string | null;
  unit: "day" | "business day";
  counted?: string;
  people: { from: "dol"; doc: "perm" | "pwd" } | { from: "recruitment" } | { from: "reports"; id: string; by: "office" | "post" | null; said: string } | { from: "sample" };
}

const I140_KIND: Readonly<Record<string, string>> = {
  "EB-1A": "eb1a", "EB-1B": "eb1b", "EB-1C": "eb1c", "EB-2-NIW": "niw",
  "EB-2": "perm", "EB-3-professional": "perm", "EB-3-skilled": "perm", "EB-3-other": "perm", "EB-3": "perm",
};
const KIND_WORDS: Readonly<Record<string, string>> = { eb1a: "EB-1A ", eb1b: "EB-1B ", eb1c: "EB-1C ", niw: "NIW ", perm: "PERM-based " };

/** Whether a case's step has people to be set beside: the same rule compareStep draws by. */
export const hasPeerTrack = (step: PeerStep, c: PeerCase): boolean => trackOf(step, c) !== null;

function trackOf(step: PeerStep, c: PeerCase): Track | null {
  const reports = (id: string, said: string, from: string | null, to: string | null, by: "office" | "post" | null = null): Track =>
    ({ from, to, unit: "day", people: { from: "reports", id, by, said } });
  const i485 = either(c.i485FilingDate, c.i485ReceiptDate);
  switch (step) {
    case "pwd":
      return { from: leadingDayOrNull(c.pwdFilingDate), to: leadingDayOrNull(c.pwdDeterminationDate), unit: "day", people: { from: "dol", doc: "pwd" } };
    case "recruitment":
      return {
        from: leadingDayOrNull(recruitmentBegan(c)),
        to: leadingDayOrNull(c.eta9089FilingDate),
        unit: "day",
        counted: "Counted from the first recruitment step to the day the PERM was filed.",
        people: { from: "recruitment" },
      };
    case "perm":
      return { from: leadingDayOrNull(c.eta9089FilingDate), to: either(c.eta9089CertificationDate, c.eta9089DenialDate), unit: "day", people: { from: "dol", doc: "perm" } };
    case "petition": {
      if (c.caseBasis === "family") return reports("i130", "whose I-130 was approved", either(c.i130FilingDate, c.i130ReceiptDate), leadingDayOrNull(c.i130ApprovalDate));
      if (petitionFormOf({ ebCategory: c.ebCategory as never }) !== "I-140") return null;
      // A PERM ends in EB-2 or EB-3, so a road that has one needs no category to know which kind its petition is.
      const kind = I140_KIND[c.ebCategory ?? ""] ?? I140_KIND[c.i140Category ?? ""] ?? (c.eta9089FilingDate || c.eta9089CertificationDate ? "perm" : null);
      if (!kind) return null;
      const filed = either(c.i140FilingDate, c.i140ReceiptDate);
      const premium = i140PremiumCounts(c);
      // Premium asked for later counts from the day USCIS received the request, as those people's days do.
      const asked = leadingDayOrNull(c.i140I907ReceivedDate);
      const later = Boolean(premium && asked && filed && asked > filed);
      const from = later ? asked : filed;
      const counted = later ? { counted: "Counted from the day USCIS received the premium request." } : {};
      const to = leadingDayOrNull(c.i140ApprovalDate);
      if (premium && (kind === "perm" || kind === "eb1a" || kind === "eb1b")) return { from, to, unit: "business day", ...counted, people: { from: "sample" } };
      return { ...reports(`i140-${premium ? "premium" : "regular"}-${kind}`, `whose ${KIND_WORDS[kind]}I-140 was decided ${premium ? "with" : "without"} premium processing`, from, to), ...counted };
    }
    case "adjustment":
      return reports("i485-gc", "I-485 was approved", i485, leadingDayOrNull(c.i485ApprovalDate), "office");
    case "biometrics":
      return reports("i485-bio", "who had their fingerprints taken for an I-485", i485, leadingDayOrNull(c.i485BiometricsDate), "office");
    case "ead":
      return reports("i485-ead", "whose work permit was approved with an I-485 pending", i485, leadingDayOrNull(c.eadApprovalDate), "office");
    case "ap":
      return reports("i485-ap", "whose travel document was approved with an I-485 pending", i485, leadingDayOrNull(c.apApprovalDate), "office");
    case "interview":
      return reports("i485-interview", "who had their I-485 interview", i485, leadingDayOrNull(c.i485InterviewDate), "office");
    case "consulate":
      return {
        ...reports("nvc-interview", "who had their visa interview", leadingDayOrNull(c.nvcDocumentarilyCompleteDate), leadingDayOrNull(c.consularInterviewDate), "post"),
        counted: "Counted from the day NVC accepted the documents to the interview.",
      };
    case "card":
      return reports("gc-card", CARD_MAILED, leadingDayOrNull(c.i485ApprovalDate), leadingDayOrNull(c.cardReceivedDate), "office");
    // A road's other steps (the visa in the passport, citizenship) have no one to be set beside.
    default:
      return null;
  }
}

/** Who the card's own wait is counted over, and from which day. */
export const CARD_MAILED = "whose card came in the mail after their approval";

const CATEGORY_KEY: Readonly<Record<string, string>> = {
  "EB-1": "eb1", "EB-1A": "eb1", "EB-1B": "eb1", "EB-1C": "eb1", "EB-2": "eb2", "EB-2-NIW": "niw",
  "EB-3": "eb3", "EB-3-professional": "eb3", "EB-3-skilled": "eb3", "EB-3-other": "ew",
};
const CATEGORY_WORDS: Readonly<Record<string, string>> = { eb1: "EB-1 ", eb2: "EB-2 ", niw: "NIW ", eb3: "EB-3 ", ew: "EB-3 other worker " };
const COUNTRY_WORDS: Readonly<Record<string, string>> = { india: "India", china: "China", mexico: "Mexico", philippines: "the Philippines" };

interface Group {
  key: string;
  who: string;
}

/** Every group the case belongs to, the closest first. */
function groupsOf(track: Track & { people: { from: "reports" } }, c: PeerCase): Group[] {
  const { id, by, said } = track.people;
  if (by === "post") {
    const post = c.consularPost ?? null;
    return [...(post ? [{ key: `post:${post}`, who: `people ${said} at ${postNameFromSlug(post)}` }] : []), { key: "", who: `people ${said}` }];
  }
  const office = by === "office" ? officeByCode(c.i485FieldOffice ?? "") : undefined;
  const at = office ? ` at ${office.name}` : "";
  if (id !== "i485-gc") return [...(office ? [{ key: `office:${office.code}`, who: `people ${said}${at}` }] : []), { key: "", who: `people ${said}` }];
  const family = c.caseBasis === "family";
  const category = family ? null : (CATEGORY_KEY[c.ebCategory ?? ""] ?? CATEGORY_KEY[c.i140Category ?? ""] ?? null);
  const line = family ? null : bulletinCountryOf(chargeabilityOf(c as never));
  const country = line && COUNTRY_WORDS[line] ? line : null;
  const people = (kind = "", from = "", where = "") => `people${from} whose ${kind || (family ? "family-based " : "employment-based ")}${said}${where}`;
  const inLine = country ? ` in ${COUNTRY_WORDS[country]}'s line` : "";
  const words = category ? CATEGORY_WORDS[category]! : "";
  return [
    ...(country && category ? [{ key: `category:${category}|country:${country}`, who: people(words, inLine) }] : []),
    ...(country ? [{ key: `country:${country}`, who: people("", inLine) }] : []),
    ...(office && category ? [{ key: `office:${office.code}|category:${category}`, who: people(words, "", at) }] : []),
    ...(office ? [{ key: `office:${office.code}`, who: people("", "", at) }] : []),
    ...(category ? [{ key: `category:${category}`, who: people(words) }] : []),
    { key: "", who: people() },
  ];
}

/** "in October to December 2026", for a window key of the stored groups. */
function windowWords(key: string): string {
  if (key === "r6") return "in the last 6 months";
  if (key === "r24") return "in the last 12 months";
  const quarter = /^(\d{4})q([1-4])$/.exec(key);
  if (!quarter) return `in ${key}`;
  const first = Number(quarter[2]) * 3 - 2;
  const name = (m: number) => monthYear(`${quarter[1]}-${String(m).padStart(2, "0")}`)!.replace(/ \d{4}$/, "");
  return `in ${name(first)} to ${name(first + 2)} ${quarter[1]}`;
}

/** When the people a step is set beside finished it: around the day the person did, or now. */
function windowsFor(end: string | null, today: string | null): string[] {
  if (!end) return ["r6", "r24"];
  const quarter = `${end.slice(0, 4)}q${Math.ceil(Number(end.slice(5, 7)) / 3)}`;
  const recent = today !== null && end <= today && daysBetween(end, today) < 183;
  return [quarter, ...(recent ? ["r6"] : []), end.slice(0, 4)];
}

const at = (cell: PeerCell, mark: (typeof MARKS)[number]): number => cell[1][MARKS.indexOf(mark)]!;
const sound = (cell: PeerCell | undefined): cell is PeerCell => !!cell && cell[0] >= REPORTED_MIN_PEOPLE && cell[1].length === MARKS.length;

/**
 * Whether the people who reported a step may stand for this case. They lean to the quick ones, so where USCIS posts a
 * time for the same thing they're held against it (reportsAgree): 505 days for nine in ten reported I-130s, against
 * 27.5 months for USCIS's quickest category, would call a fast case slow. Nothing is said before those times are read.
 */
function mayStandFor(step: PeerStep, cell: PeerCell, group: Group, c: PeerCase, figures: StepFiguresPayload | null): boolean {
  const form = step === "petition" ? (c.caseBasis === "family" ? "i130" : "i140") : step === "adjustment" ? "i485" : step === "ead" || step === "ap" ? step : null;
  if (!form) return true;
  return figures !== null && reportsAgree(form, at(cell, 90), group.key.startsWith("office:"), figures, c);
}

/** Where the person's days fall among a group's. A day on a mark is neither past it nor short of it. */
export function standingIn(cell: PeerCell, days: number): NonNullable<StepComparison["you"]> {
  const tens = MARKS.filter((m) => m % 10 === 0);
  // Fewer days than the mark nobody under it reached: at least the rest took longer. The other side the same way.
  const longer = tens.find((m) => days < at(cell, m));
  const shorter = [...tens].reverse().find((m) => days > at(cell, m));
  const of10 = longer !== undefined && longer < 50 ? { of10: 10 - longer / 10, side: "longer" as const } : shorter !== undefined && shorter > 50 ? { of10: shorter / 10, side: "shorter" as const } : null;
  return {
    days,
    pace: days < at(cell, 25) ? "quick" : days > at(cell, 75) ? "slow" : "usual",
    tenths: of10,
    gap: days - at(cell, 50),
  };
}

function compared(cell: PeerCell, group: Pick<StepComparison, "when" | "who" | "time" | "source" | "unit" | "counted">, days: number | null, bars: readonly number[] | undefined): StepComparison {
  const [width, ...counts] = bars ?? [];
  return {
    ...group,
    n: cell[0],
    p10: at(cell, 10),
    p25: at(cell, 25),
    median: at(cell, 50),
    p75: at(cell, 75),
    p90: at(cell, 90),
    bars: group.when === "now" && days !== null && width ? peerHistogram({ width, top: width * (counts.length - 1), counts }, days) : null,
    bar: null,
    you: days === null ? null : standingIn(cell, days),
  };
}

/**
 * The step beside the closest people there are enough of, or null: nothing to match, too few people, dates in the
 * wrong order, or a finished step with one of its days missing.
 */
export function compareStep(step: PeerStep, when: StepWhen, c: PeerCase, peers: StepPeersPayload | null, figures: StepFiguresPayload | null, today: string): StepComparison | null {
  const track = peers ? trackOf(step, c) : null;
  if (!peers || !track) return null;
  const { from, unit, people } = track;
  const counted = track.counted ?? null;
  const to = when === "done" ? track.to : when === "now" ? today : null;
  if (when !== "ahead" && (!from || !to || to < from || to > today)) return null;
  // Its last day is already in (an interview held, the visa still to come): those people's wait is over for this case.
  if (when === "now" && track.to && track.to <= today) return null;
  const count = unit === "business day" ? businessDaysLeft : daysBetween;
  const days = when === "ahead" ? null : count(from!, to!);
  const end = when === "done" ? to : null;

  if (people.from === "recruitment") {
    // No PERM can be filed on these days, so nobody who filed is this case's comparison: the road says what it needs.
    if (when !== "done" && filingShut(c, today)) return null;
    const waits = peers.recruitment;
    const code = (c.jobOrderState ?? "").trim().toUpperCase();
    const near = code ? waits?.groups[code] : undefined;
    const group = near ?? waits?.groups[""];
    if (!waits || !group || !sound(group.cell)) return null;
    const which = near ? "The state is the worksite's, as DOL's filed form gives it." : code ? `Too few cases in ${stateInWords(code)} to count on their own, so this is the whole country.` : "No state is saved for this job, so this is the whole country.";
    const decided = group.certified + group.denied;
    const others: StepComparison = {
      ...compared(
        group.cell,
        { when, source: "dol", unit, counted: `${counted} ${which}`, who: `PERMs ${near ? `for jobs in ${stateInWords(code)}` : "across the country"} whose recruitment began`, time: `from ${monthYear(waits.from)} to ${monthYear(waits.to)}` },
        days,
        undefined,
      ),
      ...(decided > 0 ? { outcome: `DOL certified ${formatShareOf(group.certified, decided)} of the ones it decided.` } : {}),
    };
    if (!from) return others;
    const on = (n: number) => addDaysToISO(from, n);
    return { ...others, bar: { step: "recruitment", started: from, startedAs: "First step", from: on(others.p25), likely: on(others.median), to: on(others.p75), othersDid: "filed", ...(when === "done" ? { markedAs: "Filed" } : {}) } };
  }

  if (people.from === "dol") {
    const doc = peers.dol?.[people.doc];
    if (!doc) return null;
    const [thing, act] = people.doc === "perm" ? ["PERM", "decided"] : ["PERM wage request", "answered"];
    const said = { when, source: "dol" as const, unit, counted };
    // Everyone who filed the same month, once nearly all of them have an answer: the line they stood in together.
    const same = when === "done" ? doc.filed[from!.slice(0, 7)] : undefined;
    if (sound(same)) return compared(same, { ...said, who: `everyone whose ${thing} was filed`, time: `in ${monthYear(from!.slice(0, 7))}` }, days, undefined);
    const month = end ? end.slice(0, 7) : (doc.now?.m ?? null);
    // DOL's newest month stands in for a decision after it, and only for a few months.
    const near = month && doc.decided[month] ? month : end && doc.now && doc.now.m < month! && daysBetween(`${doc.now.m}-01`, end) < 183 ? doc.now.m : null;
    const cell = near ? doc.decided[near] : undefined;
    if (!sound(cell)) return null;
    return compared(cell, { ...said, who: `everyone whose ${thing} DOL ${act}`, time: `in ${monthYear(near!)}` }, days, near === doc.now?.m ? doc.now?.bars : undefined);
  }

  if (people.from === "sample") {
    const p = peers.premium;
    // The count holds the newest weeks alone, so it speaks for a petition decided lately, pending or ahead.
    if (!p || !sound(p.cell) || (end && daysBetween(end, p.to) > 183)) return null;
    return compared(p.cell, { when, source: "sample", unit, counted, who: "premium I-140s approved", time: `from ${longDate(p.from)} to ${longDate(p.to)}` }, days, undefined);
  }

  const cells = peers.steps[people.id];
  if (!cells) return null;
  const windows = windowsFor(end, peers.today);
  for (const g of groupsOf({ ...track, people }, c)) {
    for (const w of windows) {
      const cell = cells[g.key]?.[w];
      if (sound(cell) && mayStandFor(step, cell, g, c, figures)) return compared(cell, { when, source: "reports", unit, counted, who: g.who, time: windowWords(w) }, days, cell[2]);
    }
  }
  return null;
}

/** The people who filed the same month as the case, and how many of them have an answer. */
export interface MonthStanding {
  /** "PERMs filed in February 2026". */
  who: string;
  /** How many have an answer, yes or no. */
  share: number;
  /** How many were approved, where the source tells an approval from a denial. */
  approved: number | null;
  counted: number;
  /** Every case, or a random part of them. */
  whole: boolean;
  /** What not to read into it (an I-485 month from the break on, lib/i485Kinds). */
  note?: string;
}

/** A form's cases from one filing month in our sample; null for a month it hasn't enough of, or no answer to give. */
export function sampleStanding(measured: { months: readonly SampleMonthFigure[]; filedWith?: FiledWith } | null | undefined, form: string, filed: string): MonthStanding | null {
  const m = measured?.months.find((x) => x.month === filed.slice(0, 7));
  const said = monthYear(filed.slice(0, 7));
  if (!m || !said || m.open === undefined || m.counted < REPORTED_MIN_PEOPLE) return null;
  // The sample can't tell a DACA renewal from a first request, which USCIS isn't deciding: the group says it holds both.
  const both = form === "I-821D" ? ", renewals and first requests together," : "";
  const kind = measured?.filedWith ? ` ${FILED_WITH_WORDS[measured.filedWith]}` : "";
  return { who: `${withIoeNumbers(`${form}s`)}${kind}${both} ${kind ? "in" : "filed in"} ${said}`, share: 1 - m.open, approved: m.share, counted: m.counted, whole: false, ...(mixesKinds(form, filed.slice(0, 7), measured?.filedWith) ? { note: I485_KINDS_LINE } : {}) };
}

export function monthStanding(step: PeerStep, c: PeerCase, { corpus, figures }: { corpus?: Pick<AppCaseCorpus, "backlog"> | null; figures: StepFiguresPayload | null }): MonthStanding | null {
  const filed = trackOf(step, c)?.from?.slice(0, 7);
  const said = filed ? monthYear(filed) : null;
  if (!filed || !said) return null;
  if (step === "perm") {
    const m = corpus?.backlog?.find((b) => b.month === filed);
    return m && m.total > 0 ? { who: `PERMs filed in ${said}`, share: m.decided / m.total, approved: null, counted: m.total, whole: true } : null;
  }
  if (step === "adjustment") return sampleStanding(figures && figuresForCase(figures, c).steps.i485?.measured, "I-485", filed);
  return step === "petition" && c.caseBasis === "family" ? sampleStanding(figures?.steps.i130?.measured, "I-130", filed) : null;
}

const plural = (n: number, unit: StepComparison["unit"]) => `${formatInt(n)} ${unit}${n === 1 ? "" : "s"}`;
export const inUnits = (n: number, c: Pick<StepComparison, "unit">): string => plural(n, c.unit);

/**
 * How a step under way is going. The people who filed the same month stood in line together, so once three in four of
 * them have an answer this wait is a long one, whatever the people finishing now took. While most of them still wait,
 * it isn't: the people already done are the quick ones of that line.
 */
export function paceNow(c: StepComparison, month: MonthStanding | null): "long" | "together" | "usual" | "within" {
  if (month && month.share >= 0.75) return "long";
  if (c.you?.pace === "slow") return month && month.share < 0.5 ? "together" : "long";
  return c.you && c.you.days < c.median ? "within" : "usual";
}

/** What half of them did by when, for a step nobody is quick or late at. */
const halfWords = (c: StepComparison): string => `Half ${c.bar!.othersDid} within ${plural(c.median, c.unit)}`;

/** Each side's own words for the day it's on, beside `halfWords`. */
const ON_DAY: Record<"own" | "firm", Record<"now" | "done", string>> = {
  own: { now: "You're on day", done: "Yours was filed on day" },
  firm: { now: "This case is on day", done: "This case was filed on day" },
};

/** The bar's sentence: "Half filed within 120 days of the first step. You're on day 64." */
export const barWords = (c: StepComparison, side: "own" | "firm"): string | null =>
  c.bar && c.you && c.when !== "ahead" ? `${halfWords(c)} of the first step. ${ON_DAY[side][c.when]} ${formatInt(c.you.days)}.` : null;

/** The comparison's answer in a few words: "Faster than most", "About as long as most". */
export function paceWords(c: StepComparison, month: MonthStanding | null = null): string {
  if (!c.you) return aheadWords(c);
  if (c.bar) return halfWords(c);
  if (c.when === "now") return { long: "Longer than most so far", together: "Most are still waiting, like you", within: "Still within the usual wait", usual: "About as long as most" }[paceNow(c, month)];
  return c.you.pace === "quick" ? "Faster than most" : c.you.pace === "slow" ? "Slower than most" : "About as long as most";
}

/** How long a step ahead is taking now, with what it supposes: "If you file an I-485, usually about 181 days". */
export const aheadWords = (c: StepComparison, lead?: string | null): string => `${lead ? `${lead}, usually` : "Usually"} about ${plural(c.median, c.unit)}`;

/** The sentence under it, with the figure: how far from the typical wait, and how many took longer or shorter. Null for a step ahead, whose bars say it. */
export function paceDetail(c: StepComparison, month: MonthStanding | null = null): string | null {
  if (!c.you) return null;
  const { gap, tenths } = c.you;
  if (c.when === "now") {
    if (month && month.share >= 0.75 && c.you.pace !== "slow") return `${shareWords(month)} of the ${month.who} have an answer.`;
    const done = c.source === "dol" ? "Of the cases already decided" : "Of the people already done";
    if (tenths?.side === "longer") return `${done}, ${tenths.of10} in 10 waited longer than you have so far.`;
    if (tenths) return `${done}, ${tenths.of10} in 10 took less time than this.`;
    return `${done}, half took ${plural(c.median, c.unit)} or less.`;
  }
  const by = gap === 0 ? "The same as the typical wait" : `${plural(Math.abs(gap), c.unit)} ${gap < 0 ? "faster" : "slower"} than the typical wait`;
  if (!tenths) return `${by}.`;
  return `${by}, and ${tenths.side === "longer" ? "faster" : "slower"} than ${tenths.of10} in 10.`;
}

/** Who and when, for under the answer: "Compared with 1,309 people whose employment-based I-485 was approved in the last 6 months." */
export function besideWords(c: StepComparison): string {
  const who = c.source === "dol" ? `${c.who} ${c.time} (${formatInt(c.n)} cases)` : `${formatInt(c.n)} ${c.who} ${c.time}`;
  return c.you ? `Compared with ${who}.` : `From ${who}.`;
}

/** The finished steps together: the person's days, and the typical days for the same steps, those the government decides. Null under two of them. */
export function finishedTogether(list: readonly (StepComparison | null)[]): { steps: number; days: number; typical: number } | null {
  const done = list.filter((c): c is StepComparison & { you: NonNullable<StepComparison["you"]> } => c?.when === "done" && !!c.you && !c.bar && c.unit === "day");
  return done.length < 2 ? null : { steps: done.length, days: done.reduce((n, c) => n + c.you.days, 0), typical: done.reduce((n, c) => n + c.median, 0) };
}

/** The likely days a step still ahead would end on, when the one before it has likely days and this one starts at once. */
export function aheadDays(c: StepComparison, before: { from: string; to: string } | null, today: string): { from: string; to: string } | null {
  if (!before || c.unit !== "day" || before.to < today) return null;
  const from = before.from < today ? today : before.from;
  return { from: addDaysToISO(from, c.median), to: addDaysToISO(before.to, c.median) };
}

export const shareWords = (m: Pick<MonthStanding, "share" | "counted">): string => formatShareOf(m.share * m.counted, m.counted);
