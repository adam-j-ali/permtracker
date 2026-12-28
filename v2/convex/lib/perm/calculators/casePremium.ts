/**
 * The premium processing clock a case's own dates give it, whichever form the case is: the one reader over the one
 * clock (premiumClock.ts), for both sides' case pages, the deadline list, the reminders and the estimates.
 *
 * 8 CFR 106.4(c) lists what can have premium processing (eCFR as of Dec 18 2026). Of the kinds of case kept here:
 * - the I-140 in every class but the EB-4's I-360 and the EB-5's I-526, which it doesn't list: (c)(11) to (18);
 * - an H-1B petition, (c)(2); an H-2B petition, (c)(3); an O-1 petition, (c)(6). An H-2A petition isn't listed;
 * - an OPT student's I-765, (c)(21). USCIS announces which work permits may ask ((g)(1)): the ones filed on OPT.
 * The I-539, (c)(19) and (20), has a period too, but no kind of case here is one.
 *
 * What starts it, (f)(2): for the petitions, the day USCIS received the I-907 (an O-1 whose premium came with the
 * petition: the filing day); for the I-765, the day USCIS had every prerequisite, which its status names ("Premium
 * Processing Clock Started for My Case"). An H-1B, an H-2B or an OPT case holds that day as `premiumStartDate`, and
 * without it has no clock: a filing day alone never says premium was asked for.
 *
 * What stops it, starts it again and ends it is the clock's own rule: a request for evidence on the case's own form,
 * the answer, the approval or the denial. A case that holds something only an approval gives (an O-1's validity period
 * or stamped visa, an OPT card) with no approval day has no clock: the decision came on a day it can't name.
 */
import { caseBasisOf, isCaseBasis, isEbCategory, petitionFormOf } from '../greenCard';
import { rfeEntriesOn } from '../rfeForms';
import { caseTypeOf, type CaseType } from '../workVisa';
import {
  i140PremiumClock,
  premiumBusinessDays,
  premiumClock,
  premiumDeadline,
  premiumEvents,
  premiumRequestsOn,
  type PremiumClockState,
  type PremiumForm,
  type PremiumI140Dates,
} from './premiumClock';

/** The kinds of case that can have premium processing. */
export type CasePremiumKind = 'i140' | 'o1' | 'h1b' | 'h2b' | 'opt';

/** The kinds whose clock is a form's other than the I-140. */
export type OtherPremiumKind = Exclude<CasePremiumKind, 'i140'>;

interface PremiumKindSpec {
  form: PremiumForm;
  /** What the case is waiting on, in a sentence after "your" or "the". */
  noun: string;
  filed: string;
  decided: readonly string[];
  /** What only an approval gives: with no decision day, the case has no clock. */
  settled: readonly string[];
  receipt: PremiumReceiptField;
}

/** The case field each kind's receipt is in: the number USCIS's own page is asked about. */
export type PremiumReceiptField = 'i140ReceiptNumber' | 'o1ReceiptNumber' | 'h1bReceiptNumber' | 'h2ReceiptNumber' | 'optReceiptNumber';

const KINDS = {
  o1: {
    form: 'I-129',
    noun: 'O-1 petition',
    filed: 'o1FilingDate',
    decided: ['o1ApprovalDate', 'o1DenialDate'],
    settled: ['o1ValidUntilDate', 'o1VisaIssuedDate'],
    receipt: 'o1ReceiptNumber',
  },
  h1b: { form: 'I-129', noun: 'H-1B petition', filed: 'h1bFilingDate', decided: ['h1bApprovalDate', 'h1bDenialDate'], settled: [], receipt: 'h1bReceiptNumber' },
  h2b: { form: 'I-129', noun: 'H-2B petition', filed: 'h2PetitionFilingDate', decided: ['h2PetitionApprovalDate', 'h2PetitionDenialDate'], settled: [], receipt: 'h2ReceiptNumber' },
  opt: {
    form: 'I-765',
    noun: 'OPT work permit application',
    filed: 'optFilingDate',
    decided: ['optApprovalDate', 'optDenialDate'],
    settled: ['optCardReceivedDate', 'optStartDate'],
    receipt: 'optReceiptNumber',
  },
} as const satisfies Record<OtherPremiumKind, PremiumKindSpec>;

const specOf = (kind: OtherPremiumKind): PremiumKindSpec => KINDS[kind];

/** What the case is waiting on, named in a sentence: "your I-140", "the H-1B petition". */
export function premiumNoun(kind: CasePremiumKind): string {
  return kind === 'i140' ? 'I-140' : specOf(kind).noun;
}

/** The form a kind's premium clock is on. */
export function premiumFormOf(kind: CasePremiumKind): PremiumForm {
  return kind === 'i140' ? 'I-140' : specOf(kind).form;
}

/** The case field a kind's receipt is in. */
export function premiumReceiptField(kind: CasePremiumKind): PremiumReceiptField {
  return kind === 'i140' ? 'i140ReceiptNumber' : specOf(kind).receipt;
}

type Text = string | null;

/** The fields the clock reads, on a case of any shape: an empty string or a null is no value. */
export interface CasePremiumFacts extends Omit<PremiumI140Dates, 'rfeEntries'> {
  caseType?: string | null;
  caseBasis?: string | null;
  /** The day the premium period began: the I-907's receipt, or for an I-765 the day USCIS's premium clock started. */
  premiumStartDate?: Text;
  o1Premium?: Text;
  o1FilingDate?: Text;
  o1RfeIssuedDate?: Text;
  o1RfeResponseDate?: Text;
  o1ApprovalDate?: Text;
  o1DenialDate?: Text;
  o1ValidUntilDate?: Text;
  o1VisaIssuedDate?: Text;
  h1bFilingDate?: Text;
  h1bApprovalDate?: Text;
  h1bDenialDate?: Text;
  h2PetitionFilingDate?: Text;
  h2PetitionApprovalDate?: Text;
  h2PetitionDenialDate?: Text;
  optFilingDate?: Text;
  optApprovalDate?: Text;
  optDenialDate?: Text;
  optCardReceivedDate?: Text;
  optStartDate?: Text;
  rfeEntries?: readonly { receivedDate?: string | null; responseSubmittedDate?: string | null; form?: string | null }[] | null;
}

/** What a clock counted from: which of the case's days began its current period. */
export type PremiumCountedFrom = 'i907' | 'receipt' | 'filing' | 'clock' | 'answer';

export interface CasePremium {
  kind: CasePremiumKind;
  form: PremiumForm;
  from: PremiumCountedFrom;
  /** The same for the period that ran out before USCIS acted (clock.missed), which a later one may have followed. */
  missedFrom: PremiumCountedFrom | null;
  clock: PremiumClockState;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: unknown): string | null => (typeof v === 'string' && ISO.test(v) ? v : null);

/** Which premium clock a case's kind can have, or null for a kind that can't have premium processing. */
export function premiumKindOf(c: Pick<CasePremiumFacts, 'caseType' | 'caseBasis' | 'ebCategory'>): CasePremiumKind | null {
  const type = caseTypeOf({ caseType: (c.caseType ?? undefined) as CaseType | undefined });
  if (type !== 'green-card') return type === 'h1b' || type === 'h2b' ? type : null;
  const basis = caseBasisOf({ caseBasis: isCaseBasis(c.caseBasis) ? c.caseBasis : undefined });
  if (basis === 'o1' || basis === 'opt') return basis;
  if (basis !== 'employment') return null;
  return petitionFormOf({ ebCategory: isEbCategory(c.ebCategory) ? c.ebCategory : undefined }) === 'I-140' ? 'i140' : null;
}

/** The day a form other than the I-140 began its first premium period, and which of the case's days that is. */
function startOf(kind: OtherPremiumKind, c: CasePremiumFacts): { on: string; from: PremiumCountedFrom } | null {
  const began = day(c.premiumStartDate);
  if (kind === 'o1') {
    if (c.o1Premium !== 'yes') return null;
    const filed = day(c.o1FilingDate);
    return began ? { on: began, from: 'i907' } : filed ? { on: filed, from: 'filing' } : null;
  }
  return began ? { on: began, from: kind === 'opt' ? 'clock' : 'i907' } : null;
}

/** Which of the case's days began the current period and the one that ran out: the first one's own, or an answer's. */
function countedFrom(clock: PremiumClockState, firstOn: string | null | undefined, first: PremiumCountedFrom): Pick<CasePremium, 'from' | 'missedFrom'> {
  return {
    from: clock.restarts > 0 ? 'answer' : first,
    missedFrom: clock.missed === null ? null : clock.missedStart === firstOn ? first : 'answer',
  };
}

/** The case's premium clock on `today` (null reads the dates alone), or null when it has none. */
export function casePremium(c: CasePremiumFacts, today: string | null): CasePremium | null {
  const kind = premiumKindOf(c);
  if (!kind) return null;
  if (kind === 'i140') {
    const clock = i140PremiumClock(
      { ...c, rfeEntries: (c.rfeEntries ?? []).flatMap((e) => (e.receivedDate ? [{ ...e, receivedDate: e.receivedDate }] : [])) },
      today,
    );
    if (!clock) return null;
    const [on, from] = day(c.i140I907ReceivedDate)
      ? ([c.i140I907ReceivedDate, 'i907'] as const)
      : day(c.i140ReceiptDate)
        ? ([c.i140ReceiptDate, 'receipt'] as const)
        : ([c.i140FilingDate, 'filing'] as const);
    return { kind, form: 'I-140', ...countedFrom(clock, on, from), clock };
  }
  const spec = specOf(kind);
  const held = c as Record<string, unknown>;
  const start = startOf(kind, c);
  if (!start) return null;
  const decided = spec.decided.map((f) => day(held[f])).find((d) => d !== null) ?? null;
  if (!decided && spec.settled.some((f) => !!held[f])) return null;
  const requests =
    kind === 'o1'
      ? // Two days of the case's own, kept from before a request on it held its due date, beside its entries.
        [{ asked: c.o1RfeIssuedDate, answered: c.o1RfeResponseDate }, ...premiumRequestsOn(rfeEntriesOn(c.rfeEntries, 'I-129'))]
      : premiumRequestsOn(rfeEntriesOn(c.rfeEntries, kind === 'opt' ? 'I-765' : 'I-129'));
  const clock = premiumClock(premiumEvents(start.on, requests, decided), premiumBusinessDays(spec.form), today);
  return { kind, form: spec.form, ...countedFrom(clock, start.on, start.from), clock };
}

/**
 * The first and last usual day for a premium I-140's approval, from the usual count of business days, or null unless its
 * first 15-day period is running from the filing: the count has no 45-day petitions, none asked for evidence and none
 * moved to premium later.
 */
export function premiumUsualDays(facts: CasePremiumFacts, usual: readonly [number, number] | null | undefined, today: string): [string, string] | null {
  const premium = usual ? casePremium(facts, today) : null;
  if (!usual || !premium || premium.kind !== 'i140' || premium.from === 'answer') return null;
  const received = facts.i140ReceiptDate || facts.i140FilingDate;
  if (facts.i140I907ReceivedDate && received && facts.i140I907ReceivedDate > received) return null;
  const { phase, periodStart, days } = premium.clock;
  if (phase !== 'running' || !periodStart || days !== premiumBusinessDays('I-140')) return null;
  return [premiumDeadline(periodStart, usual[0]), premiumDeadline(periodStart, usual[1])];
}

/** What USCIS's premium day is called wherever a list names it, by the form its clock is on. */
export function premiumDeadlineLabel(form: PremiumForm): string {
  return `USCIS acts on the premium ${form} by`;
}

/** The fields each kind's clock reads beside its request entries and what an H-1B or H-2B row carries already. */
const INPUT_FIELDS = {
  o1: ['premiumStartDate', 'o1Premium', 'o1FilingDate', 'o1RfeIssuedDate', 'o1RfeResponseDate', 'o1ApprovalDate', 'o1DenialDate', 'o1ValidUntilDate', 'o1VisaIssuedDate'],
  opt: ['premiumStartDate', 'optApprovalDate', 'optDenialDate', 'optCardReceivedDate', 'optStartDate'],
  h1b: ['premiumStartDate'],
  h2b: ['premiumStartDate', 'h2PetitionDenialDate'],
} as const satisfies Record<OtherPremiumKind, readonly (keyof CasePremiumFacts)[]>;

export type PremiumInputField = (typeof INPUT_FIELDS)[OtherPremiumKind][number];

/** Those fields as a list's rules read them: each present only when the case has it. */
export type PremiumFormDates = Partial<Record<PremiumInputField, string>>;

/** What a form's clock other than the I-140's is drawn from, for the lists that carry a case's dates; nothing for the rest. */
export function premiumFieldsOf(c: CasePremiumFacts): PremiumFormDates {
  const kind = premiumKindOf(c);
  if (!kind || kind === 'i140') return {};
  const out: PremiumFormDates = {};
  for (const f of INPUT_FIELDS[kind] as readonly PremiumInputField[]) {
    const v = c[f];
    if (v) out[f] = v;
  }
  return out;
}

/** Whether a case's kind can have a premium clock on a form other than the I-140. */
export function hasOtherPremiumClock(c: Pick<CasePremiumFacts, 'caseType' | 'caseBasis' | 'ebCategory'>): boolean {
  const kind = premiumKindOf(c);
  return kind !== null && kind !== 'i140';
}

/** What judges the day premium processing started (validators/premium.ts): the kind, the day, each form's filing and decision. */
export const PREMIUM_CHECK_FIELDS = [
  'caseType', 'caseBasis', 'premiumStartDate',
  'o1FilingDate', 'o1ApprovalDate', 'o1DenialDate',
  'h1bFilingDate', 'h1bApprovalDate', 'h1bDenialDate',
  'h2PetitionFilingDate', 'h2PetitionApprovalDate', 'h2PetitionDenialDate',
  'optFilingDate', 'optApprovalDate', 'optDenialDate',
] as const satisfies readonly (keyof CasePremiumFacts)[];

/** Those of them a set of fields holds, or null when it holds no day to judge. */
export function premiumCheckOf(fields: object): CasePremiumFacts | null {
  const source = fields as Record<string, unknown>;
  if (!source.premiumStartDate) return null;
  return Object.fromEntries(PREMIUM_CHECK_FIELDS.map((f) => [f, source[f]])) as CasePremiumFacts;
}

/** The day the petition or application itself was filed, for a kind whose premium day the case keeps. */
export function premiumFiledOn(kind: OtherPremiumKind, c: CasePremiumFacts): string | null {
  return day((c as Record<string, unknown>)[specOf(kind).filed]);
}

/** The day the petition or application was approved or denied, or null while it waits. */
export function premiumDecidedOn(kind: OtherPremiumKind, c: CasePremiumFacts): string | null {
  return specOf(kind).decided.map((f) => day((c as Record<string, unknown>)[f])).find((d) => d !== null) ?? null;
}
