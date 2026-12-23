import { RFE_ENTRY_FORMS, rfeEntriesOn, rfeFormWords } from '../rfeForms';
import { petitionFormOf, type EbCategory } from '../greenCard';

/**
 * One open request at a time, as perm_flow.md has it: a new RFI is added once the one before it is answered, and a new
 * RFE once the one before it on the same form is. The case form holds the Add button until then; this is the same rule
 * for every other way a case is saved.
 */
interface Entry {
  form?: string | null;
  receivedDate?: string | null;
  responseSubmittedDate?: string | null;
}

export interface RequestEntryProblem {
  ruleId: 'V-RFI-06' | 'V-RFE-07';
  field: 'rfiEntries' | 'rfeEntries';
  message: string;
}

const open = (entries: readonly Entry[]) => entries.filter((e) => e.receivedDate && !e.responseSubmittedDate).length;

export function requestEntryProblems(c: { rfiEntries?: readonly Entry[] | null; rfeEntries?: readonly Entry[] | null; ebCategory?: string | null }): RequestEntryProblem[] {
  const out: RequestEntryProblem[] = [];
  if (open(c.rfiEntries ?? []) > 1) {
    out.push({ ruleId: 'V-RFI-06', field: 'rfiEntries', message: 'Only one RFI can be open at a time. Add the day the earlier one was answered first.' });
  }
  for (const form of RFE_ENTRY_FORMS) {
    if (open(rfeEntriesOn(c.rfeEntries, form)) > 1) {
      out.push({ ruleId: 'V-RFE-07', field: 'rfeEntries', message: `Only one RFE on the ${rfeFormWords(form, petitionFormOf({ ebCategory: (c.ebCategory ?? undefined) as EbCategory | undefined }))} can be open at a time. Add the day the earlier one was answered first.` });
    }
  }
  return out;
}
