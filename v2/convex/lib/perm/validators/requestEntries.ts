import { LATER_DECISIONS_CLOSED, LATER_DECISIONS_OPEN } from '../../laterDecisions';
import { requestNoticeOf, REVOCABLE_FORMS, RFE_ENTRY_FORMS, rfeEntriesOn, rfeFormOf, rfeFormWords } from '../rfeForms';
import { petitionFormOf, type EbCategory } from '../greenCard';
import { dolRequestsLeft, requestsLeft } from '../openRequests';

/**
 * One open request at a time, as perm_flow.md has it: a new RFI is added once the one before it is answered, and a new
 * RFE once the one before it on the same form is. The case form holds the Add button until then; this is the same rule
 * for every other way a case is saved.
 */
interface Entry {
  id?: string | null;
  notice?: string | null;
  form?: string | null;
  receivedDate?: string | null;
  responseSubmittedDate?: string | null;
}

export interface RequestEntryProblem {
  ruleId: 'V-RFI-06' | 'V-RFE-07' | 'V-RFE-08';
  field: 'rfiEntries' | 'rfeEntries';
  message: string;
}

const waiting = (entries: readonly Entry[]) => entries.filter((e) => e.receivedDate && !e.responseSubmittedDate).length;

/** Whether a case can't keep one of these: a notice it doesn't already hold while the switch is off, or one to revoke what isn't a petition. */
function noticeProblem(e: Entry, kept: readonly Entry[]): string | null {
  const notice = requestNoticeOf(e);
  if (!notice) return null;
  if (!LATER_DECISIONS_OPEN && !kept.some((k) => k.id === e.id && requestNoticeOf(k) === notice)) return LATER_DECISIONS_CLOSED;
  return notice === 'revoke' && !REVOCABLE_FORMS.includes(rfeFormOf(e)) ? 'USCIS revokes a petition alone, so pick a notice of intent to deny.' : null;
}

/**
 * The requests of an import file's case that can be kept, and why each other can't. A notice left out goes whole: saved
 * without its name it would read as a request for evidence.
 */
export function importableRequests<T extends Entry>(entries: readonly T[] | null | undefined): { kept: T[]; leftOut: RequestEntryProblem[] } {
  const kept: T[] = [];
  const leftOut: RequestEntryProblem[] = [];
  for (const e of entries ?? []) {
    const message = noticeProblem(e, []);
    if (message) leftOut.push({ ruleId: 'V-RFE-08', field: 'rfeEntries', message: `${message} That entry was left out.` });
    else kept.push(e);
  }
  return { kept, leftOut };
}

/**
 * `kept` is what the case holds before this save, so a notice it already has is never refused, and a decision already on
 * it ends a request as it does everywhere (../openRequests.ts).
 */
export function requestEntryProblems(c: { rfiEntries?: readonly Entry[] | null; rfeEntries?: readonly Entry[] | null; ebCategory?: string | null }, kept: { rfeEntries?: readonly Entry[] | null } = {}): RequestEntryProblem[] {
  const out: RequestEntryProblem[] = [];
  // The decisions as this save leaves them: what it sends, else what the case holds.
  const facts = { ...kept, ...Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) };
  if (waiting(dolRequestsLeft(facts, [...(c.rfiEntries ?? [])])) > 1) {
    out.push({ ruleId: 'V-RFI-06', field: 'rfiEntries', message: 'Only one RFI can be open at a time. Add the day the earlier one was answered first.' });
  }
  const refused = (c.rfeEntries ?? []).flatMap((e) => noticeProblem(e, kept.rfeEntries ?? []) ?? [])[0];
  if (refused) out.push({ ruleId: 'V-RFE-08', field: 'rfeEntries', message: refused });
  for (const form of RFE_ENTRY_FORMS) {
    if (waiting(requestsLeft(facts, rfeEntriesOn(c.rfeEntries, form))) > 1) {
      out.push({ ruleId: 'V-RFE-07', field: 'rfeEntries', message: `Only one RFE on the ${rfeFormWords(form, petitionFormOf({ ebCategory: (c.ebCategory ?? undefined) as EbCategory | undefined }))} can be open at a time. Add the day the earlier one was answered first.` });
    }
  }
  return out;
}
