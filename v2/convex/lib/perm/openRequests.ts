/**
 * Whether a request from USCIS or DOL still waits for an answer: the one rule, for the deadlines and their reminders,
 * the calendar, the digest, the list's status, the road's "To do now", the estimates and the assistant.
 *
 * One is over once it's answered, or once its own form is decided on or after the day it came, answered or not: a
 * request for evidence or a notice of intent to deny by that form's approval or denial, DOL's request for information by
 * the PERM's. A notice of intent to revoke is about an approval, so only a revocation ends it. A decision dated before
 * the request leaves it open: it was made on an earlier filing, or one of the two days is wrong, and the dates can't say
 * which. A withdrawal has no day on a case, so it ends nothing here.
 *
 * It reads the dates and changes nothing: the request stays on the case, unanswered.
 */
import { isValidISODate } from '../dateValidation';
import { petitionRevokedOn } from '../laterDecisions';
import { namedRfeForm, requestNoticeOf, rfeFormOf, type RfeEntryForm } from './rfeForms';
import { caseTypeOf } from './workVisa';

interface Request {
  form?: string | null;
  notice?: string | null;
  receivedDate?: string | null;
  responseSubmittedDate?: string | null;
}

const dayOf = (c: object, field: string): string | null => {
  const v = (c as Record<string, unknown>)[field];
  return typeof v === 'string' && isValidISODate(v) ? v : null;
};

/** The days each form's decision is on: its approval and denial, and the card only an approval gives. */
const DECIDED: Record<Exclude<RfeEntryForm, 'I-765' | 'I-129'>, readonly string[]> = {
  'I-140': ['i140ApprovalDate', 'i140DenialDate'],
  'I-485': ['i485ApprovalDate', 'i485DenialDate', 'cardReceivedDate'],
  'I-131': ['apApprovalDate', 'apDenialDate', 'apReceivedDate'],
  'I-130': ['i130ApprovalDate', 'i130DenialDate'],
  'I-129F': ['k1ApprovalDate', 'k1DenialDate'],
  'N-400': ['n400ApprovalDate', 'n400DenialDate'],
  'I-751': ['i751ApprovalDate', 'i751DenialDate'],
  'I-821': ['i821ApprovalDate', 'i821DenialDate'],
  'I-821D': ['i821dApprovalDate', 'i821dDenialDate'],
  'I-730': ['i730ApprovalDate', 'i730DenialDate'],
};

/** Those days for the form an entry is on, on this kind of case: the I-765 and the I-129 are each more than one filing. */
function decisionFields(c: object, e: Request): readonly string[] {
  const { caseBasis, caseType } = c as { caseBasis?: unknown; caseType?: Parameters<typeof caseTypeOf>[0]['caseType'] };
  const form = rfeFormOf(e);
  if (form === 'I-765') {
    if (caseBasis === 'opt') return ['optApprovalDate', 'optDenialDate', 'optCardReceivedDate'];
    if (caseBasis === 'h4') return ['h4ApprovalDate', 'h4DenialDate', 'h4CardReceivedDate'];
    return ['eadApprovalDate', 'eadDenialDate', 'eadReceivedDate'];
  }
  if (form === 'I-129') {
    const type = caseTypeOf({ caseType });
    if (type === 'h1b') return ['h1bApprovalDate', 'h1bDenialDate'];
    return type === 'green-card' ? ['o1ApprovalDate', 'o1DenialDate'] : ['h2PetitionApprovalDate', 'h2PetitionDenialDate'];
  }
  // One naming no form is the case's own petition's, and a family case's is the I-130.
  return DECIDED[caseBasis === 'family' && namedRfeForm(e) === null ? 'I-130' : form];
}

/** Every field the rule reads beside a request, for a form that has to watch them. */
export const REQUEST_ENDED_BY = [
  'caseType', 'caseBasis', 'ebCategory', 'petitionRevokedDate', 'eta9089CertificationDate', 'eta9089DenialDate',
  ...Object.values(DECIDED).flat(),
  'eadApprovalDate', 'eadDenialDate', 'eadReceivedDate', 'optApprovalDate', 'optDenialDate', 'optCardReceivedDate',
  'h4ApprovalDate', 'h4DenialDate', 'h4CardReceivedDate', 'h1bApprovalDate', 'h1bDenialDate',
  'o1ApprovalDate', 'o1DenialDate', 'h2PetitionApprovalDate', 'h2PetitionDenialDate',
] as const;

const endedBy = (e: Request, decided: readonly (string | null)[]): boolean =>
  !!e.receivedDate && decided.some((on) => on !== null && on >= e.receivedDate!);

/** Whether a decision ended a request or notice from USCIS, whatever its answer says. */
export function rfeEnded(c: object, e: Request): boolean {
  if (requestNoticeOf(e) === 'revoke') return endedBy(e, [petitionRevokedOn(c)]);
  return endedBy(e, decisionFields(c, e).map((f) => dayOf(c, f)));
}

/** The same for DOL's request for information on the PERM. */
export function rfiEnded(c: object, e: Request): boolean {
  return endedBy(e, [dayOf(c, 'eta9089CertificationDate'), dayOf(c, 'eta9089DenialDate')]);
}

/** The entries `ended` doesn't close unanswered: the same list when that's all of them. */
function left<T extends Request>(entries: T[], ended: (e: T) => boolean): T[] {
  const kept = entries.filter((e) => e.responseSubmittedDate || !ended(e));
  return kept.length === entries.length ? entries : kept;
}

/** A case's requests and notices from USCIS without the ones a decision ended unanswered. An answered one stays. */
export function requestsLeft<T extends Request>(c: object, entries: T[]): T[] {
  return left(entries, (e) => rfeEnded(c, e));
}

/** The same for DOL's requests for information. */
export function dolRequestsLeft<T extends Request>(c: object, entries: T[]): T[] {
  return left(entries, (e) => rfiEnded(c, e));
}
