/**
 * Taking a request off a case: removing an RFI or RFE, or taking back the day one was answered. A request is named by
 * its kind, form and the day it was received, as the case's page names it. Requests the assistant never reads (those on
 * a filing of the person's own, convex/lib/perm/rfeForms.ts) can't be named here, and stay as they are. On a case whose
 * kind is the person's own business every name and record is built from the dates alone (greenCard.ts requestsInDates):
 * a request's form, title or description would name the kind.
 */

import { longDate } from '@convex/lib/months';
import { PERSONAL_ONLY_BASES, requestsInDates, type CaseBasis } from '@convex/lib/perm/greenCard';
import { requestNoun, rfeFormOf, rfeFormWords, type RfeEntryForm } from '@convex/lib/perm/rfeForms';
import { unseenRequestLine } from './ownRequests';
import type { CaseDoc } from './actionBase';

export interface RequestRef {
  type: 'RFI' | 'RFE';
  form?: RfeEntryForm;
  receivedDate: string;
}

type Rfi = NonNullable<CaseDoc['rfiEntries']>[number];
type Rfe = NonNullable<CaseDoc['rfeEntries']>[number];
type Entry = Rfi | Rfe;

interface Lists {
  rfiEntries: Rfi[];
  rfeEntries: Rfe[];
}

/** "RFE on the I-485 received May 1, 2026" (an RFI has no form, and a case of the person's own names none). */
function requestName(type: RequestRef['type'], e: Entry, basis: CaseBasis, petitionForm: string): string {
  const form = type === 'RFE' && !PERSONAL_ONLY_BASES.has(basis) ? rfeFormOf(e as Rfe) : null;
  const noun = form ? `${requestNoun((e as Rfe).notice, form)} on the ${rfeFormWords(form, petitionForm)}` : type;
  return `${noun} received ${longDate(e.receivedDate)}`;
}

/** Everything the request held, so it can be put back. */
function requestRecord(type: RequestRef['type'], e: Entry, basis: CaseBasis, petitionForm: string): string {
  const parts = [
    `response due ${longDate(e.responseDueDate)}`,
    e.responseSubmittedDate ? `answered ${longDate(e.responseSubmittedDate)}` : 'not answered',
    ...(e.title ? [`title "${e.title}"`] : []),
    ...(e.description ? [`description "${e.description}"`] : []),
  ];
  return `${requestName(type, e, basis, petitionForm)}: ${parts.join(', ')}`;
}

/** A kind's requests as the assistant may read them on this case. */
const visibleOf = (type: RequestRef['type'], lists: Lists, basis: CaseBasis): Entry[] =>
  requestsInDates<Entry[]>(basis, type === 'RFI' ? lists.rfiEntries : lists.rfeEntries);

/** The request named, as the assistant may read it, or the question to ask. */
function find(ref: RequestRef, lists: Lists, basis: CaseBasis, petitionForm: string): Entry | string {
  const visible = visibleOf(ref.type, lists, basis);
  const found = visible.filter(
    (e) => e.receivedDate === ref.receivedDate && (ref.type === 'RFI' || !ref.form || PERSONAL_ONLY_BASES.has(basis) || rfeFormOf(e as Rfe) === ref.form),
  );
  if (found.length === 1) return found[0]!;
  if (found.length > 1) {
    return `More than one ${ref.type} was received ${longDate(ref.receivedDate)}: ${found.map((e) => requestName(ref.type, e, basis, petitionForm)).join('; ')}. Ask which, or say to change it on the case's page.`;
  }
  const have = visible.length
    ? `It shows: ${visible.map((e) => requestName(ref.type, e, basis, petitionForm)).join('; ')}. Ask which one.`
    : `It shows no ${ref.type}.`;
  const unseen = ref.type === 'RFE' ? unseenRequestLine() : null;
  return `This case shows no ${ref.type} received ${longDate(ref.receivedDate)}. ${have}${unseen ? ` ${unseen}` : ''}`;
}

/**
 * The case's lists after the removals and the answered days taken back, with a line for each, or the question to ask.
 */
export function editRequests(
  current: CaseDoc,
  remove: readonly RequestRef[],
  reopen: readonly RequestRef[],
  basis: CaseBasis,
  petitionForm: string,
): { ask: string } | (Partial<Lists> & { changes: string[] }) {
  const lists: Lists = {
    rfiEntries: (current.rfiEntries ?? []).map((e) => ({ ...e })),
    rfeEntries: (current.rfeEntries ?? []).map((e) => ({ ...e })),
  };
  const touched = new Set<keyof Lists>();
  const changes: string[] = [];
  const key = (t: RequestRef['type']): keyof Lists => (t === 'RFI' ? 'rfiEntries' : 'rfeEntries');
  // The stored entry, with all its words, behind the one that was named.
  const stored = (t: RequestRef['type'], e: Entry): Entry => (lists[key(t)] as Entry[]).find((x) => x.id === e.id)!;

  for (const ref of reopen) {
    const e = find(ref, lists, basis, petitionForm);
    if (typeof e === 'string') return { ask: e };
    if (!e.responseSubmittedDate) return { ask: `The ${requestName(ref.type, e, basis, petitionForm)} has no answered day to take back.` };
    changes.push(`${requestName(ref.type, e, basis, petitionForm)}: the answered day (${longDate(e.responseSubmittedDate)}) taken back, so it's open again`);
    delete stored(ref.type, e).responseSubmittedDate;
    touched.add(key(ref.type));
  }
  for (const ref of remove) {
    const e = find(ref, lists, basis, petitionForm);
    if (typeof e === 'string') return { ask: e };
    changes.push(`Remove ${requestRecord(ref.type, e, basis, petitionForm)}`);
    lists[key(ref.type)] = (lists[key(ref.type)] as Entry[]).filter((x) => x.id !== e.id) as never;
    touched.add(key(ref.type));
  }
  return {
    ...(touched.has('rfiEntries') ? { rfiEntries: lists.rfiEntries } : {}),
    ...(touched.has('rfeEntries') ? { rfeEntries: lists.rfeEntries } : {}),
    changes,
  };
}

/** What a saved change took away, read from the case before and after it: the requests gone, and answered days taken back. */
export function requestsReplaced(before: CaseDoc, after: CaseDoc, basis: CaseBasis, petitionForm: string): string[] {
  const out: string[] = [];
  for (const type of ['RFI', 'RFE'] as const) {
    const field = type === 'RFI' ? 'rfiEntries' : 'rfeEntries';
    const now = new Map(((after[field] ?? []) as Entry[]).map((e) => [e.id, e]));
    const was = visibleOf(type, { rfiEntries: before.rfiEntries ?? [], rfeEntries: before.rfeEntries ?? [] }, basis);
    for (const e of was) {
      const kept = now.get(e.id);
      if (!kept) out.push(`Removed ${requestRecord(type, e, basis, petitionForm)}`);
      else if (e.responseSubmittedDate && !kept.responseSubmittedDate) {
        out.push(`${requestName(type, e, basis, petitionForm)} was answered ${longDate(e.responseSubmittedDate)} before`);
      }
    }
  }
  return out;
}
