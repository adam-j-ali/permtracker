/**
 * The chat's write actions (src/lib/ai/caseActions.ts).
 *
 * Oct 12 2026: the chat said an update had saved when the dates had put the
 * stage somewhere else, sent the whole recruitment list where one method was
 * meant to be added, took the wage in cents, and archived cases by deleting
 * them. Each test below fails on one of those.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchQuery = vi.fn();
const fetchMutation = vi.fn();
vi.mock('convex/nextjs', () => ({
  fetchQuery: (...a: unknown[]) => fetchQuery(...a),
  fetchMutation: (...a: unknown[]) => fetchMutation(...a),
}));

import { api } from '@convex/_generated/api';
import { getFunctionName } from 'convex/server';

/** Convex's api object hands out a new reference per access: compare by name. */
const is = (fn: unknown, ref: unknown) => getFunctionName(fn as never) === getFunctionName(ref as never);
import type { Doc } from '@convex/_generated/dataModel';
import {
  buildCaseUpdate,
  caseLabel,
  dateNeededFor,
  hashAction,
  prepareAction,
  prepareCreateCase,
  prepareUpdateCase,
  runAction,
  toStoredMethod,
} from '../caseActions';
import { CreateCaseInputSchema, UpdateCaseInputSchema, type UpdateCaseInput } from '../tools';
import { requiresConfirmation } from '../tool-permissions';
import { changeText, type ChangeLine } from '../actionBase';
import { requestsReplaced } from '../requestEdits';
import { extractActiveDeadlines } from '@convex/lib/perm/deadlines';

const ID = 'k577zsgc2hqkypgjp070hhnh458g4dyg';

function caseDoc(extra: Partial<Doc<'cases'>> = {}): Doc<'cases'> {
  return {
    _id: ID,
    _creationTime: 1,
    userId: 'u1',
    employerName: 'Acme Corp',
    beneficiaryIdentifier: '',
    positionTitle: 'Senior DevOps Engineer',
    caseStatus: 'recruitment',
    progressStatus: 'working',
    priorityLevel: 'normal',
    isFavorite: false,
    isProfessionalOccupation: true,
    recruitmentApplicantsCount: 0,
    additionalRecruitmentMethods: [
      { method: 'local_newspaper', date: '2026-07-29', description: 'THE DAILY HERALD' },
    ],
    tags: [],
    documents: [],
    calendarSyncEnabled: true,
    showOnTimeline: true,
    createdAt: 1,
    updatedAt: 1000,
    ...extra,
  } as unknown as Doc<'cases'>;
}

const params = (p: Partial<UpdateCaseInput>): UpdateCaseInput => ({ caseId: ID, ...p }) as UpdateCaseInput;

beforeEach(() => {
  fetchQuery.mockReset();
  fetchMutation.mockReset();
});

describe('buildCaseUpdate', () => {
  it('adds a recruitment method and keeps the ones already there', () => {
    const out = buildCaseUpdate(
      params({ addRecruitmentMethods: [{ method: 'job_website_ad', date: '2026-06-28', endDate: '2026-07-27' }] }),
      caseDoc(),
    );
    if ('kind' in out) throw new Error('expected a change');
    const list = out.args.additionalRecruitmentMethods as unknown[];
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ method: 'local_newspaper', description: 'THE DAILY HERALD' });
    // Stored the way the case form stores a posting over a period.
    expect(list[1]).toEqual({ method: 'job_website_ad', date: '', description: '', startDate: '2026-06-28', endDate: '2026-07-27' });
  });

  it('asks for the end date of a posting that runs over a period', () => {
    const out = buildCaseUpdate(params({ addRecruitmentMethods: [{ method: 'employer_website', date: '2026-06-29' }] }), caseDoc());
    expect(out).toMatchObject({ kind: 'answer', response: { needsInfo: true } });
  });

  it('takes the wage in dollars as given', () => {
    const out = buildCaseUpdate(params({ pwdWageAmount: 137000 }), caseDoc());
    if ('kind' in out) throw new Error('expected a change');
    expect(out.args.pwdWageAmount).toBe(137000);
    expect(out.changes.map(changeText).join(' ')).toContain('$137,000');
  });

  it('adds an RFI with its due date worked out, and refuses a second open one', () => {
    const out = buildCaseUpdate(params({ addRfi: { receivedDate: '2026-10-01' } }), caseDoc());
    if ('kind' in out) throw new Error('expected a change');
    expect(out.args.rfiEntries).toEqual([expect.objectContaining({ receivedDate: '2026-10-01', responseDueDate: '2026-10-31' })]);

    const open = caseDoc({ rfiEntries: [{ id: 'rfi_1', receivedDate: '2026-09-01', responseDueDate: '2026-10-01', createdAt: 1 }] });
    expect(buildCaseUpdate(params({ addRfi: { receivedDate: '2026-10-01' } }), open)).toMatchObject({ kind: 'answer' });
    const answered = buildCaseUpdate(params({ rfiResponseSubmittedDate: '2026-09-20' }), open);
    if ('kind' in answered) throw new Error('expected a change');
    expect((answered.args.rfiEntries as { responseSubmittedDate?: string }[])[0]!.responseSubmittedDate).toBe('2026-09-20');
  });

  it("takes the due day DOL's letter prints, on a new RFI or the open one, never one that isn't after it came", () => {
    const added = buildCaseUpdate(params({ addRfi: { receivedDate: '2026-10-05', responseDueDate: '2026-10-31' } }), caseDoc());
    if ('kind' in added) throw new Error('expected a change');
    expect(added.args.rfiEntries).toEqual([expect.objectContaining({ responseDueDate: '2026-10-31' })]);

    const open = caseDoc({ rfiEntries: [{ id: 'rfi_1', receivedDate: '2026-09-05', responseDueDate: '2026-10-05', createdAt: 1 }] });
    const changed = buildCaseUpdate(params({ rfiResponseDueDate: '2026-10-01' }), open);
    if ('kind' in changed) throw new Error('expected a change');
    expect(changed.args.rfiEntries).toEqual([expect.objectContaining({ id: 'rfi_1', responseDueDate: '2026-10-01' })]);
    expect(changed.changes.map(changeText).join(' ')).toContain('due');
    expect(buildCaseUpdate(params({ rfiResponseDueDate: '2026-09-05' }), open)).toMatchObject({ kind: 'answer' });
    expect(buildCaseUpdate(params({ rfiResponseDueDate: '2026-10-01' }), caseDoc())).toMatchObject({ kind: 'answer' });
  });

  it('records an RFE on the form it names, one open RFE per form, and asks which when both are open', () => {
    const i485 = buildCaseUpdate(params({ addRfe: { receivedDate: '2026-10-01', responseDueDate: '2026-12-27' }, rfeForm: 'I-485' }), caseDoc());
    if ('kind' in i485) throw new Error('expected a change');
    expect(i485.args.rfeEntries).toEqual([expect.objectContaining({ form: 'I-485', receivedDate: '2026-10-01' })]);
    // The I-140's open request doesn't block one on the I-485, and an entry naming no form stays the I-140's.
    const openI140 = caseDoc({ rfeEntries: [{ id: 'rfe_1', receivedDate: '2026-09-01', responseDueDate: '2026-11-27', createdAt: 1 }] });
    const both = buildCaseUpdate(params({ addRfe: { receivedDate: '2026-10-01', responseDueDate: '2026-12-27' }, rfeForm: 'I-485' }), openI140);
    if ('kind' in both) throw new Error('expected a change');
    expect(both.args.rfeEntries).toHaveLength(2);
    expect(buildCaseUpdate(params({ addRfe: { receivedDate: '2026-10-01', responseDueDate: '2026-12-27' } }), openI140)).toMatchObject({ kind: 'answer' });
    // One the petition's approval ended doesn't stand in the way of the next.
    const ended = buildCaseUpdate(params({ addRfe: { receivedDate: '2026-10-01', responseDueDate: '2026-12-27' } }), { ...openI140, i140ApprovalDate: '2026-09-20' });
    expect('kind' in ended ? null : ended.args.rfeEntries).toHaveLength(2);
    // With both open, an answer date without a form asks which.
    const twoOpen = caseDoc({ rfeEntries: [
      { id: 'rfe_1', receivedDate: '2026-09-01', responseDueDate: '2026-11-27', createdAt: 1 },
      { id: 'rfe_2', form: 'I-485', receivedDate: '2026-10-01', responseDueDate: '2026-12-27', createdAt: 2 },
    ] } as Partial<Doc<'cases'>>);
    expect(buildCaseUpdate(params({ rfeResponseSubmittedDate: '2026-11-01' }), twoOpen)).toMatchObject({ kind: 'answer' });
    const answered = buildCaseUpdate(params({ rfeResponseSubmittedDate: '2026-11-01', rfeForm: 'I-485' }), twoOpen);
    if ('kind' in answered) throw new Error('expected a change');
    const list = answered.args.rfeEntries as { form?: string; responseSubmittedDate?: string }[];
    expect(list.find((e) => e.form === 'I-485')?.responseSubmittedDate).toBe('2026-11-01');
    expect(list.find((e) => !e.form)?.responseSubmittedDate).toBeUndefined();
  });

  it('puts an H-1B case\'s RFE on its petition, and refuses a form the case can\'t have one on', () => {
    const addRfe = { receivedDate: '2026-10-01', responseDueDate: '2026-12-27' };
    const h1b = caseDoc({ caseType: 'h1b' });
    const added = buildCaseUpdate(params({ addRfe }), h1b);
    if ('kind' in added) throw new Error('expected a change');
    expect(added.args.rfeEntries).toEqual([expect.objectContaining({ form: 'I-129' })]);
    expect(buildCaseUpdate(params({ addRfe, rfeForm: 'I-485' }), h1b)).toMatchObject({ kind: 'answer' });
    expect(buildCaseUpdate(params({ addRfe, rfeForm: 'I-129' }), caseDoc())).toMatchObject({ kind: 'answer' });
  });

  it('adds a note and changes one without touching the rest', () => {
    const c = caseDoc({ notes: [{ id: 'note_a', content: 'Call client', createdAt: 1, status: 'pending' }] });
    const out = buildCaseUpdate(params({ addNote: { content: 'Send docs' }, noteChanges: [{ id: 'note_a', status: 'done' }] }), c);
    if ('kind' in out) throw new Error('expected a change');
    const notes = out.args.notes as { id: string; status: string; content: string }[];
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatchObject({ id: 'note_a', status: 'done' });
    expect(notes[1]).toMatchObject({ content: 'Send docs', status: 'pending' });
  });

  it('clears a field by sending null, and refuses one both set and cleared', () => {
    const c = caseDoc({ i140FilingDate: '2026-09-01' });
    const out = buildCaseUpdate(params({ clearFields: ['i140FilingDate'] }), c);
    if ('kind' in out) throw new Error('expected a change');
    expect(out.args.i140FilingDate).toBeNull();
    expect(buildCaseUpdate(params({ i140FilingDate: '2026-09-02', clearFields: ['i140FilingDate'] }), c)).toMatchObject({ kind: 'answer' });
  });

  it("records the steps past the I-140, the category and the countries, each in the form's words", () => {
    const out = buildCaseUpdate(
      params({ i485FilingDate: '2026-10-01', ebCategory: 'EB-3-other', countryOfBirth: 'IN', greenCardPath: 'adjustment' }),
      caseDoc(),
    );
    if ('kind' in out) throw new Error('expected a change');
    expect(out.args).toMatchObject({
      i485FilingDate: '2026-10-01',
      ebCategory: 'EB-3-other',
      countryOfBirth: 'IN',
      greenCardPath: 'adjustment',
    });
    const words = out.changes.map(changeText).join(' | ');
    expect(words).toContain('I-485 filed');
    expect(words).toContain('EB-3, other worker');
    expect(words).toContain('India');
    expect(words).toContain('Adjustment of status in the US (I-485)');
  });

  it("keeps an H-1B case's own dates, asks when the case is another kind, and never takes a day that isn't one", () => {
    const h1b = caseDoc({ caseType: 'h1b' });
    const set = (field: string, value: string, c = h1b) => buildCaseUpdate({ caseId: ID, workVisaDetails: [{ field, value }] } as never, c);
    const h1bEnd = set('h1bEndDate', '2027-09-30') as { changes: ChangeLine[] };
    expect(h1bEnd).toMatchObject({ args: { h1bEndDate: '2027-09-30' } });
    expect(h1bEnd.changes.map(changeText)).toEqual(['H-1B end: Sep 30, 2027 (none before)']);
    expect(set('h1bEndDate', 'next fall')).toMatchObject({ kind: 'answer', response: { changed: false } });
    expect(set('h1bEndDate', '2027-02-30')).toMatchObject({ kind: 'answer' });
    expect(set('h2EndDate', '2027-09-30')).toMatchObject({ kind: 'answer' });
    expect(set('h1bEndDate', '2027-09-30', caseDoc())).toMatchObject({ kind: 'answer' });
  });

  it('takes a case off the timeline, and nothing else', () => {
    const out = buildCaseUpdate(params({ showOnTimeline: false }), caseDoc());
    if ('kind' in out) throw new Error('expected a change');
    expect(out.args).toEqual(expect.objectContaining({ showOnTimeline: false }));
    expect(out.changes).toHaveLength(1);
  });

  it('clears the date the card arrived', () => {
    const out = buildCaseUpdate(params({ clearFields: ['cardReceivedDate'] }), caseDoc({ cardReceivedDate: '2027-04-12' }));
    if ('kind' in out) throw new Error('expected a change');
    expect(out.args.cardReceivedDate).toBeNull();
  });

  it('sets the stage by hand only when asked, with the override flag', () => {
    const out = buildCaseUpdate(params({ caseStatus: 'eta9089', progressStatus: 'filed', setStageByHand: true }), caseDoc());
    if ('kind' in out) throw new Error('expected a change');
    expect(out.args).toMatchObject({ caseStatus: 'eta9089', progressStatus: 'filed', progressStatusOverride: true });
    const plain = buildCaseUpdate(params({ caseStatus: 'eta9089', progressStatus: 'filed' }), caseDoc());
    if ('kind' in plain) throw new Error('expected a change');
    expect(plain.args).not.toHaveProperty('caseStatus');
  });
});

describe('prepareUpdateCase: the deadlines that come with a day', () => {
  it('names each one that moves on the card, never one that was typed or stayed', async () => {
    fetchQuery.mockImplementation(async (fn: never) => {
      if (is(fn, api.cases.previewUpdate)) {
        return {
          valid: true, errors: [], caseStatus: 'pwd', progressStatus: 'working', stageFollowsDates: true,
          workedOut: { pwdExpirationDate: '2027-06-30', filingWindowOpens: '2026-02-01', eta9089ExpirationDate: undefined },
        };
      }
      return caseDoc({ filingWindowOpens: '2026-02-01', eta9089ExpirationDate: '2027-01-01' });
    });
    const out = await prepareUpdateCase(params({ pwdDeterminationDate: '2026-12-30' }), 't');
    expect(out.kind).toBe('plan');
    expect((out as { changes: ChangeLine[] }).changes.map(changeText)).toEqual(
      expect.arrayContaining(['Wage determination expires: Jun 30, 2027 (none before)', 'I-140 has to be filed by: cleared (was Jan 1, 2027)']),
    );
    expect(JSON.stringify(out)).not.toContain('can be filed from');
  });

  it('leaves out a deadline whose step the case has already passed, unless it was there and moved', async () => {
    const at = async (current: Record<string, unknown>) => {
      fetchQuery.mockImplementation(async (fn: never) =>
        is(fn, api.cases.previewUpdate)
          ? { valid: true, errors: [], caseStatus: 'i140', progressStatus: 'filed', stageFollowsDates: true,
              workedOut: { pwdExpirationDate: '2014-06-30', eta9089ExpirationDate: '2015-01-28' } }
          : caseDoc(current));
      return JSON.stringify(await prepareUpdateCase(params({ pwdDeterminationDate: '2013-12-30' }), 't'));
    };
    const past = await at({ eta9089FilingDate: '2014-02-10', i140FilingDate: '2014-09-01' });
    expect(past).not.toContain('Wage determination expires');
    expect(past).not.toContain('I-140 has to be filed by');
    // The I-140 isn't filed yet: its deadline is the one that matters, the wage determination's isn't.
    const open = await at({ eta9089FilingDate: '2014-02-10' });
    expect(open).not.toContain('Wage determination expires');
    expect(open).toContain('I-140 has to be filed by');
    // A day that was already on the case and moved is always named.
    expect(await at({ eta9089FilingDate: '2014-02-10', i140FilingDate: '2014-09-01', pwdExpirationDate: '2014-05-01' })).toContain('Wage determination expires');
  });
});

describe('runAction createCase', () => {
  it('says the deadlines the new case works out in words', async () => {
    fetchMutation.mockResolvedValue(ID);
    fetchQuery.mockResolvedValue(caseDoc({ pwdDeterminationDate: '2026-12-30', pwdExpirationDate: '2027-06-30' }));
    const out = await runAction('createCase', { employerName: 'Acme', pwdDeterminationDate: '2026-12-30' }, 't');
    expect(out.summary).toContain('Worked out from the dates: Wage determination expires: Jun 30, 2027');
    expect(out.result).toMatchObject({ workedOut: [expect.stringContaining('Wage determination expires')] });
  });
});

describe('prepareUpdateCase: the stage follows the dates', () => {
  it("asks for the ETA 9089 filing date when only the stage was asked for, and changes nothing", async () => {
    fetchQuery.mockImplementation(async (fn: unknown) => {
      if (is(fn, api.cases.get)) return caseDoc();
      if (is(fn, api.cases.previewUpdate)) return { valid: true, errors: [], caseStatus: 'recruitment', progressStatus: 'working', stageFollowsDates: true };
      throw new Error('unexpected query');
    });
    const out = await prepareUpdateCase(params({ caseStatus: 'eta9089', progressStatus: 'filed' }), 't');
    expect(out.kind).toBe('answer');
    if (out.kind !== 'answer') return;
    expect(out.response).toMatchObject({ needsInfo: true, changed: false });
    expect(String(out.response.message)).toContain('ETA 9089 filing date');
    expect(fetchMutation).not.toHaveBeenCalled();
  });

  it("names an EB-5 petition by its own form, the category the change sets included", async () => {
    let current: Record<string, unknown> = { ebCategory: 'EB-5' };
    fetchQuery.mockImplementation(async (fn: unknown) => {
      if (is(fn, api.cases.get)) return { ...caseDoc(), caseStatus: 'i140', progressStatus: 'working', ...current };
      if (is(fn, api.cases.previewUpdate)) return { valid: true, errors: [], caseStatus: 'i140', progressStatus: 'filed', stageFollowsDates: true };
      throw new Error('unexpected query');
    });
    const stage = async (p: Record<string, unknown>) => {
      const out = await prepareUpdateCase(params(p), 't');
      if (out.kind !== 'plan') throw new Error('expected a plan');
      return out.changes.map(changeText).find((x) => x.startsWith('Stage: '));
    };
    expect(await stage({ i140FilingDate: '2026-10-09' })).toMatch(/^Stage: I-526.* to I-526, filed$/);
    expect(await stage({ i140FilingDate: '2026-10-09', ebCategory: 'EB-4' })).toMatch(/^Stage: I-526.* to I-360, filed$/);
    current = {};
    expect(await stage({ i140FilingDate: '2026-10-09', ebCategory: 'EB-5' })).toMatch(/^Stage: I-140.* to I-526, filed$/);
  });

  it('plans the change when the date gives the stage asked for', async () => {
    fetchQuery.mockImplementation(async (fn: unknown) => {
      if (is(fn, api.cases.get)) return caseDoc();
      if (is(fn, api.cases.previewUpdate)) return { valid: true, errors: [], caseStatus: 'eta9089', progressStatus: 'filed', stageFollowsDates: true };
      throw new Error('unexpected query');
    });
    const out = await prepareUpdateCase(params({ eta9089FilingDate: '2026-10-09', caseStatus: 'eta9089', progressStatus: 'filed' }), 't');
    expect(out.kind).toBe('plan');
    if (out.kind !== 'plan') return;
    expect(out.args).toEqual({ id: ID, eta9089FilingDate: '2026-10-09' });
    expect(out.caseUpdatedAt).toBe(1000);
    expect(out.changes.map(changeText).join('\n')).toContain('Stage: Recruitment, working on it to ETA 9089, filed');
  });

  it('reports a broken PERM rule instead of planning', async () => {
    fetchQuery.mockImplementation(async (fn: unknown) => {
      if (is(fn, api.cases.get)) return caseDoc();
      return { valid: false, errors: ['[V-ETA-02] eta9089_filing_date: ETA 9089 must be filed within 180 days'], caseStatus: 'recruitment', progressStatus: 'working', stageFollowsDates: true };
    });
    const out = await prepareUpdateCase(params({ eta9089FilingDate: '2027-06-01' }), 't');
    expect(out).toMatchObject({ kind: 'answer', response: { problems: ['ETA 9089 must be filed within 180 days'] } });
  });

  it("a case that doesn't exist is said so", async () => {
    fetchQuery.mockResolvedValue(null);
    expect(await prepareUpdateCase(params({ positionTitle: 'X' }), 't')).toMatchObject({ kind: 'answer' });
  });
});

describe('runAction reads the case back', () => {
  it('says what was saved and the stage afterwards', async () => {
    const after = caseDoc({ eta9089FilingDate: '2026-10-09', caseStatus: 'eta9089', progressStatus: 'filed', updatedAt: 2000 });
    fetchQuery.mockResolvedValueOnce(caseDoc()).mockResolvedValueOnce(after);
    fetchMutation.mockResolvedValue(ID);
    const out = await runAction('updateCase', { id: ID, eta9089FilingDate: '2026-10-09' }, 't');
    expect(out.ok).toBe(true);
    expect(out.result).toMatchObject({ success: true, stage: 'ETA 9089, filed', notSaved: [] });
    expect(String(out.result.message)).toContain('ETA 9089 filing date: Oct 9, 2026');
  });

  it("says 'not saved' when the case doesn't hold what was sent", async () => {
    fetchQuery.mockResolvedValueOnce(caseDoc()).mockResolvedValueOnce(caseDoc());
    fetchMutation.mockResolvedValue(ID);
    const out = await runAction('updateCase', { id: ID, caseStatus: 'eta9089', progressStatus: 'filed', progressStatusOverride: true }, 't');
    expect(out.ok).toBe(false);
    expect(out.result.success).toBe(false);
    expect((out.result.notSaved as string[]).join(' ')).toContain('Stage');
  });

  it('archiving closes the case and never deletes it', async () => {
    fetchQuery.mockResolvedValue(caseDoc({ caseStatus: 'closed' }));
    fetchMutation.mockResolvedValue({ successCount: 1, failedCount: 0, unchangedCount: 0, results: [] });
    const out = await runAction('archiveCase', { ids: [ID], status: 'closed', closureReason: 'manual' }, 't');
    expect(out.ok).toBe(true);
    const called = fetchMutation.mock.calls.map((c) => getFunctionName(c[0]));
    expect(called).toContain('cases:bulkUpdateStatus');
    expect(called).not.toContain('cases:remove');
    expect(called).not.toContain('cases:bulkRemove');
  });

  it('calendar sync turns it on explicitly, never by toggling', async () => {
    fetchQuery.mockResolvedValue(caseDoc({ calendarSyncEnabled: true }));
    fetchMutation.mockResolvedValue(true);
    await runAction('syncToCalendar', { id: ID }, 't');
    expect(getFunctionName(fetchMutation.mock.calls[0]![0])).toBe('cases:enableCalendarSync');
  });

  it('settings go to Convex as numbers and lists, never BigInt', async () => {
    fetchMutation.mockResolvedValue(null);
    fetchQuery.mockResolvedValue({ urgentDeadlineDays: 5, reminderDaysBefore: [14, 7, 1] });
    const plan = await prepareAction('updateSettings', { settings: { urgentDeadlineDays: 5, reminderDaysBefore: [1, 7, 14, 7] } }, 't');
    if (plan.kind !== 'plan') throw new Error('expected a plan');
    expect(plan.args).toEqual({ urgentDeadlineDays: 5, reminderDaysBefore: [14, 7, 1] });
    const out = await runAction('updateSettings', plan.args, 't');
    expect(out.ok).toBe(true);
    for (const v of Object.values(fetchMutation.mock.calls[0]![1] as Record<string, unknown>)) {
      expect(typeof v).not.toBe('bigint');
    }
  });
});

describe('a case read that fails is never "not found" and never "not done"', () => {
  const down = new Error('fetch failed');

  it.each(['updateCase', 'archiveCase', 'reopenCase', 'deleteCase', 'syncToCalendar'] as const)(
    '%s says the case could not be read, so nothing was changed',
    async (tool) => {
      fetchQuery.mockRejectedValue(down);
      const out = await prepareAction(tool, tool === 'updateCase' ? params({ notes: 'x' }) : { caseId: ID }, 't');
      expect(out.kind).toBe('answer');
      const text = JSON.stringify(out);
      expect(text).not.toMatch(/wasn't found|deleted, or the id/);
      expect(text).toMatch(/couldn't be read just now/);
    },
  );

  it('a closed case that cannot be read back is reported as closed, unconfirmed', async () => {
    fetchMutation.mockResolvedValue({ successCount: 1, failedCount: 0, unchangedCount: 0, results: [] });
    fetchQuery.mockRejectedValue(down);
    const out = await runAction('archiveCase', { ids: [ID], status: 'closed', closureReason: 'manual' }, 't');
    expect(String(out.result.message)).not.toMatch(/wasn't closed/);
    expect(String(out.result.message)).toMatch(/couldn't be read back/);
  });

  it('a calendar change that cannot be read back says so, rather than a change that did not happen', async () => {
    fetchMutation.mockResolvedValue(true);
    fetchQuery.mockRejectedValue(down);
    const out = await runAction('unsyncFromCalendar', { id: ID }, 't');
    expect(String(out.result.message)).not.toMatch(/didn't change/);
    expect(String(out.result.message)).toMatch(/couldn't be read back/);
  });

  it('a deleted case that cannot be read back is not claimed as gone', async () => {
    fetchMutation.mockResolvedValue(null);
    fetchQuery.mockResolvedValueOnce(caseDoc()).mockRejectedValueOnce(down);
    const out = await runAction('deleteCase', { id: ID }, 't');
    expect(String(out.result.message)).toMatch(/couldn't be read back/);
  });

  it('a case that is really gone is still "not found"', async () => {
    fetchQuery.mockResolvedValue(null);
    expect(JSON.stringify(await prepareAction('archiveCase', { caseId: ID }, 't'))).toMatch(/wasn't found/);
  });
});

describe('a case the assistant makes', () => {
  it("sends every field its tool takes, so none is heard and dropped", async () => {
    fetchQuery.mockImplementation(async (fn: unknown) =>
      is(fn, api.cases.previewCreate) ? { valid: true, errors: [], caseStatus: 'pwd', progressStatus: 'working' } : { duplicates: [] },
    );
    const said: Record<string, unknown> = Object.fromEntries(Object.keys(CreateCaseInputSchema.shape).map((f) => [f, `told ${f}`]));
    Object.assign(said, {
      caseStatus: 'pwd',
      progressStatus: 'working',
      setStageByHand: true,
      caseBasis: 'employment',
      additionalRecruitmentMethods: [{ method: 'job_fair', date: '2026-03-02', description: 'Campus fair' }],
      caseType: 'green-card',
      workVisaDetails: undefined,
    });
    const visa = await prepareAction('createCase', { caseType: 'h1b', workVisaDetails: [{ field: 'h1bEndDate', value: '2027-09-30' }] }, 't');
    expect(visa).toMatchObject({ kind: 'plan', args: { h1bEndDate: '2027-09-30' } });
    const plan = await prepareAction('createCase', said, 't');
    if (plan.kind !== 'plan') throw new Error('expected a plan');
    const sentAs: Record<string, string> = { foreignWorkerId: 'beneficiaryIdentifier', setStageByHand: 'progressStatusOverride' };
    const dropped = Object.keys(said).filter((f) => f !== 'workVisaDetails' && JSON.stringify(plan.args[sentAs[f] ?? f]) !== JSON.stringify(said[f]));
    expect(dropped).toEqual([]);
  });
});

describe('prepareAction for closing and calendars', () => {
  it("won't propose closing a case that's already closed", async () => {
    fetchQuery.mockResolvedValue(caseDoc({ caseStatus: 'closed' }));
    expect(await prepareAction('archiveCase', { caseId: ID }, 't')).toMatchObject({ kind: 'answer' });
  });

  it("won't propose calendar sync when Google Calendar isn't connected", async () => {
    fetchQuery.mockImplementation(async (fn: unknown) => (is(fn, api.cases.get) ? caseDoc({ calendarSyncEnabled: false }) : { googleCalendarConnected: false }));
    const out = await prepareAction('syncToCalendar', { caseId: ID }, 't');
    expect(out).toMatchObject({ kind: 'answer' });
  });

  it('bulk changes use the ids named, never every case, and refuse ids from another account', async () => {
    fetchQuery.mockResolvedValue({ cases: [{ _id: ID, employerName: 'A', caseStatus: 'pwd' }, { _id: 'other1other1other1other1other1ot', employerName: 'B', caseStatus: 'pwd' }] });
    const plan = await prepareAction('bulkArchiveCases', { caseIds: [ID], all: true }, 't');
    if (plan.kind !== 'plan') throw new Error('expected a plan');
    expect(plan.args.ids).toEqual([ID]);
    expect(await prepareAction('bulkArchiveCases', { caseIds: ['notminenotminenotminenotminenotm'] }, 't')).toMatchObject({ kind: 'answer' });
  });
});

describe('deleting cases from the chat', () => {
  it('says the case can be restored from Settings for 30 days, and that its documents and log are erased now', async () => {
    fetchQuery.mockResolvedValue(caseDoc());
    const plan = await prepareAction('deleteCase', { caseId: ID }, 't');
    if (plan.kind !== 'plan') throw new Error('expected a plan');
    const said = JSON.stringify(plan);
    expect(said).toMatch(/restore it for 30 days from Recently deleted in Settings/);
    expect(said).toMatch(/documents and recruitment log are erased now/);
    expect(said).not.toMatch(/undone|for good/);

    fetchMutation.mockResolvedValue(ID);
    fetchQuery.mockReset();
    fetchQuery.mockResolvedValueOnce(caseDoc()).mockResolvedValueOnce(null);
    const out = await runAction('deleteCase', { id: ID }, 't');
    expect(String(out.result.message)).toMatch(/^Deleted .*You can restore it for 30 days/);
    expect(out.result.deletedIds).toEqual([ID]);

    // Still there when read back: nothing to undo.
    fetchQuery.mockReset();
    fetchQuery.mockResolvedValue(caseDoc());
    expect((await runAction('deleteCase', { id: ID }, 't')).result.deletedIds).toBeUndefined();
  });

  it('says the same for a bulk delete, and nothing about restoring when none were deleted', async () => {
    fetchQuery.mockResolvedValue({ cases: [{ _id: ID, employerName: 'A', caseStatus: 'pwd' }] });
    const plan = await prepareAction('bulkDeleteCases', { caseIds: [ID] }, 't');
    if (plan.kind !== 'plan') throw new Error('expected a plan');
    expect(JSON.stringify(plan)).toMatch(/restore it for 30 days/);
    expect(JSON.stringify(plan)).not.toMatch(/undone|for good/);

    // One went and one failed: the Undo is for the one that went.
    fetchMutation.mockResolvedValue({ successCount: 1, failedCount: 1, deletedIds: [ID] });
    expect((await runAction('bulkDeleteCases', { ids: [ID, 'other'] }, 't')).result.deletedIds).toEqual([ID]);

    fetchMutation.mockResolvedValue({ successCount: 1, failedCount: 0, deletedIds: [ID] });
    const out = await runAction('bulkDeleteCases', { ids: [ID] }, 't');
    expect(String(out.result.message)).toMatch(/You can restore it for 30 days/);
    fetchMutation.mockResolvedValue({ successCount: 0, failedCount: 1 });
    const none = await runAction('bulkDeleteCases', { ids: [ID] }, 't');
    expect(String(none.result.message)).not.toMatch(/restore/);
  });
});

describe('small pieces', () => {
  it('hashes the same change the same, ignoring generated ids and times', () => {
    const a = { id: ID, notes: [{ id: 'note_1_abc', content: 'x', createdAt: 1, status: 'pending' }] };
    const b = { notes: [{ status: 'pending', content: 'x', createdAt: 2, id: 'note_2_def' }], id: ID };
    expect(hashAction('updateCase', a)).toBe(hashAction('updateCase', b));
    expect(hashAction('updateCase', a)).not.toBe(hashAction('createCase', a));
  });

  it('names the date each stage needs', () => {
    expect(dateNeededFor('eta9089', 'filed')).toBe('the ETA 9089 filing date');
    expect(dateNeededFor('i140', 'approved')).toBe('the I-140 approval date');
    expect(dateNeededFor('recruitment')).toBe('the PWD determination date');
    expect(dateNeededFor('i485', 'filed')).toBe('the I-485 filing date');
    expect(dateNeededFor('consular', 'under_review')).toBe('the consular interview date');
    expect(dateNeededFor('complete')).toBe('the date the green card arrived');
  });

  it('stores a single-date method with its date', () => {
    expect(toStoredMethod({ method: 'local_newspaper', date: '2026-07-29', description: 'Star' })).toEqual({
      method: 'local_newspaper',
      date: '2026-07-29',
      description: 'Star',
    });
  });
});

describe('prepareCreateCase keeps the job', () => {
  it('copies the SOC code, its title and the job description into the new case', async () => {
    fetchQuery.mockImplementation(async (fn: unknown) => {
      if (is(fn, api.cases.previewCreate)) return { valid: true, errors: [], caseStatus: 'pwd', progressStatus: 'working' };
      if (is(fn, api.cases.checkDuplicates)) return { duplicates: [] };
      throw new Error('unexpected query');
    });
    const prepared = await prepareCreateCase(
      {
        employerName: 'Acme Corp',
        positionTitle: 'Software Engineer',
        socCode: '15-1252',
        socTitle: 'Software Developers',
        jobDescriptionPositionTitle: 'Software Engineer',
        jobDescription: 'Develop software.\n\n- Analyze user needs.',
      } as Parameters<typeof prepareCreateCase>[0],
      'token',
    );
    const preview = fetchQuery.mock.calls.find(([fn]) => is(fn, api.cases.previewCreate))?.[1] as Record<string, unknown>;
    expect(preview).toMatchObject({
      socCode: '15-1252',
      socTitle: 'Software Developers',
      jobDescriptionPositionTitle: 'Software Engineer',
      jobDescription: 'Develop software.\n\n- Analyze user needs.',
    });
    expect(prepared.kind).toBe('plan');
  });
});

describe('a case without an employer or a job title', () => {
  it('plans one with neither, and names it plainly', async () => {
    fetchQuery.mockImplementation(async (fn: unknown) => {
      if (is(fn, api.cases.previewCreate)) return { valid: true, errors: [], caseStatus: 'i485', progressStatus: 'working' };
      if (is(fn, api.cases.checkDuplicates)) return { duplicates: [] };
      throw new Error('unexpected query');
    });
    const prepared = await prepareCreateCase({ i485FilingDate: '2025-03-03' } as Parameters<typeof prepareCreateCase>[0], 'token');
    const preview = fetchQuery.mock.calls.find(([fn]) => is(fn, api.cases.previewCreate))?.[1] as Record<string, unknown>;
    expect(preview).not.toHaveProperty('employerName');
    expect(preview).not.toHaveProperty('positionTitle');
    expect(prepared.kind).toBe('plan');
    if (prepared.kind === 'plan') expect(prepared.description).toBe('Create a case: a case');
  });

  it('the create tool needs neither', () => {
    expect(CreateCaseInputSchema.safeParse({}).success).toBe(true);
  });

  it('caseLabel says only what the case has', () => {
    expect(caseLabel({ employerName: 'Acme', beneficiaryIdentifier: 'J.D.', positionTitle: 'Engineer' })).toBe('Acme for J.D. (Engineer)');
    expect(caseLabel({ employerName: '', beneficiaryIdentifier: '', positionTitle: '' })).toBe('a case');
  });

  it('a case with no employer goes by whose it is', () => {
    expect(caseLabel({ householdRole: 'spouse' })).toBe("your spouse's case");
    expect(caseLabel({ householdRole: 'spouse' }, true)).toBe("Your spouse's case");
    expect(caseLabel({ ownRoad: true })).toBe('your case');
    expect(caseLabel({ employerName: 'eBay', ownRoad: true }, true)).toBe('eBay');
  });
});

describe('a case with no worker name, as the assistant names it', () => {
  it('reads Name needed', () => {
    expect(caseLabel({ employerName: 'Acme', beneficiaryIdentifier: '[NEEDS ENTRY]' })).toBe('Acme for Name needed');
  });
});

describe('a change keeps the form’s rules', () => {
  const previews = () =>
    fetchQuery.mockImplementation((fn: unknown) =>
      is(fn, api.cases.previewCreate) || is(fn, api.cases.previewUpdate)
        ? { valid: true, errors: [], caseStatus: 'pwd', progressStatus: 'working', stageFollowsDates: true }
        : { duplicates: [] },
    );

  it('keeps every day a new case is given, and every argument the schema takes', async () => {
    previews();
    const sent = CreateCaseInputSchema.parse({ employerName: 'Acme', i140ApprovalDate: '2026-06-01', eta9089DenialDate: '2026-03-01' });
    const prepared = await prepareCreateCase(sent, 'token');
    expect(prepared).toMatchObject({ kind: 'plan', args: { i140ApprovalDate: '2026-06-01', eta9089DenialDate: '2026-03-01' } });
    const taken = new Set(Object.keys(CreateCaseInputSchema.shape));
    const changeOnly = ['caseId', 'stageFollowsDates', 'addRecruitmentMethods', 'removeRecruitmentMethods', 'addRfi', 'rfiResponseDueDate', 'rfiResponseSubmittedDate', 'addRfe', 'rfeResponseSubmittedDate', 'rfeForm', 'addNote', 'noteChanges', 'clearFields', 'removeRequests', 'clearRequestAnswers'];
    expect(Object.keys(UpdateCaseInputSchema.shape).filter((k) => !taken.has(k) && !changeOnly.includes(k))).toEqual([]);
  });

  it('puts no PERM day, stage or RFI on an H-1B case', async () => {
    previews();
    const h1b = caseDoc({ caseType: 'h1b', isProfessionalOccupation: false, additionalRecruitmentMethods: [] });
    fetchQuery.mockImplementation((fn: unknown) => (is(fn, api.cases.get) ? h1b : { valid: true, errors: [], caseStatus: 'pwd', progressStatus: 'working', stageFollowsDates: true }));
    for (const change of [{ eta9089FilingDate: '2026-06-01' }, { addRfi: { receivedDate: '2026-06-01' } }, { caseStatus: 'i140' as const }]) {
      expect(await prepareUpdateCase(params(change), 'token')).toMatchObject({ kind: 'answer', response: { changed: false } });
    }
  });

  it('refuses a recruitment step dated outside its days, and judges only the step being added', async () => {
    const c = caseDoc({ pwdDeterminationDate: '2026-05-01', additionalRecruitmentMethods: [{ method: 'job_fair', date: '2026-01-05' }] });
    fetchQuery.mockImplementation((fn: unknown) => (is(fn, api.cases.get) ? c : { valid: true, errors: [], caseStatus: 'recruitment', progressStatus: 'working', stageFollowsDates: true }));
    const early = await prepareUpdateCase(params({ addRecruitmentMethods: [{ method: 'radio_ad', date: '2026-02-01' }] }), 'token');
    expect(early).toMatchObject({ kind: 'answer', response: { problems: [expect.stringContaining('Radio ad')] } });
    const fine = await prepareUpdateCase(params({ addRecruitmentMethods: [{ method: 'tv_ad', date: '2026-06-01' }] }), 'token');
    // A TV ad is kept as the form keeps it, a list of airings.
    expect(fine).toMatchObject({ kind: 'plan', args: { additionalRecruitmentMethods: [expect.anything(), { method: 'tv_ad', date: '', subEntries: [{ date: '2026-06-01' }] }] } });
  });

  it('asks before deleting or writing over what has no earlier copy', () => {
    for (const tool of ['deleteNotification', 'deleteJobDescriptionTemplate', 'updateJobDescriptionTemplate']) {
      expect(requiresConfirmation(tool, 'auto')).toBe(true);
    }
  });
});

describe('taking a request off a case', () => {
  const first = { id: 'rfe_a', receivedDate: '2026-03-02', responseDueDate: '2026-05-29', responseSubmittedDate: '2026-04-10', title: 'Ability to pay', createdAt: 1 };
  const second = { id: 'rfe_b', receivedDate: '2026-06-01', responseDueDate: '2026-08-28', createdAt: 2 };
  const withRequests = (extra: Partial<Doc<'cases'>> = {}) =>
    caseDoc({ caseStatus: 'i140', progressStatus: 'rfi_rfe', i140FilingDate: '2026-02-02', rfeEntries: [first, second], ...extra } as never);
  const built = (p: Partial<UpdateCaseInput>, c = withRequests()) => buildCaseUpdate(params(p), c);

  it('removes the one received that day and keeps the other, saying what goes', () => {
    const out = built({ removeRequests: [{ type: 'RFE', receivedDate: '2026-06-01' }] });
    if ('kind' in out) throw new Error('expected a change');
    expect(out.args.rfeEntries).toEqual([first]);
    expect(out.changes.map(changeText)[0]).toContain('June 1, 2026');
    expect(out.changes.map(changeText)[0]).toContain('August 28, 2026');
  });

  it('asks about one that is not there', () => {
    const out = built({ removeRequests: [{ type: 'RFE', receivedDate: '2026-07-01' }] });
    expect('kind' in out && out.response.message).toContain('shows no RFE received July 1, 2026');
  });

  it('takes its deadline with it', () => {
    const out = built({ removeRequests: [{ type: 'RFE', receivedDate: '2026-06-01' }] });
    if ('kind' in out) throw new Error('expected a change');
    const due = (entries: unknown) =>
      extractActiveDeadlines({ ...withRequests(), rfeEntries: entries } as never, '2026-06-02').filter((d) => d.date === '2026-08-28');
    expect(due(withRequests().rfeEntries)).toHaveLength(1);
    expect(due(out.args.rfeEntries)).toHaveLength(0);
  });

  it('takes back an answered day, and can add an answered one', () => {
    const out = built({ clearRequestAnswers: [{ type: 'RFE', receivedDate: '2026-03-02' }] });
    if ('kind' in out) throw new Error('expected a change');
    expect((out.args.rfeEntries as { responseSubmittedDate?: string }[])[0]).not.toHaveProperty('responseSubmittedDate');
    const back = buildCaseUpdate(
      params({ addRfe: { receivedDate: '2026-01-05', responseDueDate: '2026-04-01', answeredDate: '2026-02-01' } }),
      withRequests(),
    );
    if ('kind' in back) throw new Error('expected a change');
    expect(back.args.rfeEntries).toHaveLength(3);
  });

  it('leaves a request on the person\'s own filing alone, and never says it is not there', () => {
    const theirs = { id: 'rfe_c', receivedDate: '2026-06-01', responseDueDate: '2026-08-28', form: 'N-400' as const, createdAt: 3 };
    const own = caseDoc({ caseBasis: 'n400', rfeEntries: [theirs] } as never);
    const out = built({ removeRequests: [{ type: 'RFE', receivedDate: '2026-06-01' }] }, own);
    expect('kind' in out && out.response.message).toContain('nothing here says when one is');
  });

  it('shows its card even in auto mode', async () => {
    fetchQuery.mockImplementation(async (fn: unknown) =>
      is(fn, api.cases.get) ? withRequests() : { valid: true, errors: [], caseStatus: 'i140', progressStatus: 'filed', stageFollowsDates: true },
    );
    const out = await prepareUpdateCase(params({ removeRequests: [{ type: 'RFE', receivedDate: '2026-06-01' }] }), 't');
    expect(out).toMatchObject({ kind: 'plan', permissionType: 'destructive' });
  });
});

describe('what a removed request tells the assistant', () => {
  const entry = { id: 'rfe_a', receivedDate: '2026-06-01', responseDueDate: '2026-08-28', title: 'Ability to pay', description: 'Tax returns', createdAt: 1 };
  const removing = (extra: Partial<Doc<'cases'>>, form?: 'I-485') => {
    const before = caseDoc({ rfeEntries: [{ ...entry, ...(form ? { form } : {}) }], ...extra } as never);
    const out = buildCaseUpdate(params({ removeRequests: [{ type: 'RFE', receivedDate: '2026-06-01' }] }), before);
    if ('kind' in out) throw new Error('expected a change');
    const basis = before.caseBasis ?? 'employment';
    return [...out.changes, ...requestsReplaced(before, { ...before, rfeEntries: [] }, basis, 'I-140')].join(' ');
  };

  it("gives the dates alone on a case whose kind is the person's own", () => {
    const said = removing({ caseBasis: 'o1' }, 'I-485');
    expect(said).toContain('RFE received June 1, 2026');
    expect(said).toContain('August 28, 2026');
    expect(said).not.toMatch(/I-485|Ability to pay|Tax returns/);
  });

  it('gives the form and words on an ordinary I-140 case', () => {
    expect(removing({})).toMatch(/I-140.*Ability to pay.*Tax returns/);
  });
});

describe('the answered day of a request', () => {
  const rfi = { id: 'rfi_a', receivedDate: '2026-12-03', responseDueDate: '2027-01-02', createdAt: 1 };
  const change = (on: string, before: Doc<'cases'>) => {
    const out = buildCaseUpdate(params({ rfiResponseSubmittedDate: on }), before);
    return 'kind' in out ? JSON.stringify(out) : { line: out.changes.map(changeText).join(' '), list: out.args.rfiEntries };
  };

  it('is corrected when the request was already answered, never added as a second request', () => {
    const before = caseDoc({ rfiEntries: [{ ...rfi, responseSubmittedDate: '2026-12-29' }] } as never);
    expect(change('2026-12-30', before)).toEqual({
      line: 'RFI received Dec 3, 2026: answered Dec 29, 2026 to Dec 30, 2026',
      list: [{ ...rfi, responseSubmittedDate: '2026-12-30' }],
    });
    expect(change('2026-12-29', before)).toMatch(/already shows as answered Dec 29, 2026/);
  });

  it("is read back as saved when the stored entry's fields come in another order", async () => {
    const stored = caseDoc({ rfiEntries: [{ responseSubmittedDate: '2026-12-29', receivedDate: '2026-12-03', responseDueDate: '2027-01-02', id: 'rfi_a', createdAt: 1 }] } as never);
    fetchMutation.mockResolvedValue(null);
    fetchQuery.mockResolvedValue(stored);
    const out = await runAction('updateCase', { id: ID, rfiEntries: [{ ...rfi, responseSubmittedDate: '2026-12-29' }] }, 't');
    expect(out.result).toMatchObject({ success: true, notSaved: [] });
  });

  it("never names or answers a request the assistant doesn't read", () => {
    const before = caseDoc({ caseBasis: 'o1', rfeEntries: [{ id: 'rfe_a', receivedDate: '2026-06-01', responseDueDate: '2026-08-28', form: 'I-129', createdAt: 1 }] } as never);
    const out = buildCaseUpdate(params({ rfeResponseSubmittedDate: '2026-07-01' }), before);
    expect(JSON.stringify(out)).not.toContain('2026-06-01');
    expect(out).toMatchObject({ kind: 'answer' });
  });
});

describe('the case a message names', () => {
  const meant = { words: 'P. Venter also had a radio ad on September 3' };
  const other = { caseId: 'k577zsgc2hqkypgjp070hhnh458other', employerName: 'Northwind Analytics', beneficiaryIdentifier: 'P. Venter', positionTitle: 'Data Lead' };

  it('is the only one changed: the open page is never taken for it', async () => {
    fetchQuery.mockResolvedValue({ thisOne: false, others: [other] });
    const out = await prepareAction('archiveCase', { caseId: ID }, 't', '', meant);
    expect(out).toMatchObject({ kind: 'answer', response: { changed: false, theyNamed: [{ caseId: other.caseId }] } });
  });

  it("isn't swapped for the open page's when no case has that name", async () => {
    fetchQuery.mockResolvedValue({ thisOne: false, others: [] });
    const out = await prepareAction('archiveCase', { caseId: ID }, 't', '', { words: 'Close the case for Globex', missed: 'Globex' });
    expect(JSON.stringify(out)).toContain('no case of theirs matches');
  });

  it("is asked about when its employer has several and no card would show which", async () => {
    const several = { thisOne: true, oneOfSeveral: true, others: [other] };
    fetchQuery.mockResolvedValue(several);
    expect(await prepareAction('archiveCase', { caseId: ID }, 't', '', { ...meant, unseen: true })).toMatchObject({ kind: 'answer', response: { changed: false } });
    fetchQuery.mockReset().mockResolvedValueOnce(several).mockResolvedValueOnce(caseDoc());
    expect(await prepareAction('archiveCase', { caseId: ID }, 't', '', meant)).toMatchObject({ kind: 'plan' });
  });

  it('goes ahead when the message names this one, or nobody', async () => {
    for (const thisOne of [true, false]) {
      fetchQuery.mockReset().mockResolvedValueOnce({ thisOne, others: [] }).mockResolvedValueOnce(caseDoc());
      expect(await prepareAction('archiveCase', { caseId: ID }, 't', '', { words: 'close it' })).toMatchObject({ kind: 'plan' });
    }
  });
});

describe('what nobody said is asked', () => {
  const today = () => new Date().toISOString().slice(0, 10);

  it("never saves today's date for an approval told without its day", async () => {
    const words = 'My Northwind case was approved';
    const out = await prepareAction('updateCase', { caseId: ID, i140ApprovalDate: today() }, 't', words, { words: '' });
    expect(out).toMatchObject({ kind: 'answer', response: { changed: false, needsInfo: true } });
    expect(fetchQuery).not.toHaveBeenCalled();
  });

  it('asks before an approval takes the place of a saved one, and names the saved day', async () => {
    fetchQuery.mockResolvedValue(caseDoc({ i140ApprovalDate: '2026-07-14' }));
    const out = await prepareUpdateCase(params({ i140ApprovalDate: '2026-12-20' }), 't', 'My I-140 was approved on December 20');
    expect(out).toMatchObject({ kind: 'answer', response: { changed: false, needsInfo: true } });
    expect(JSON.stringify(out)).toContain('Jul 14, 2026');
  });

  it("sends a waiting person's change to their own case when they named none", async () => {
    const road = { caseId: 'k577zsgc2hqkypgjp070hhnh458road', employerName: 'Northwind Analytics', beneficiaryIdentifier: '', positionTitle: '' };
    fetchQuery.mockResolvedValue({ thisOne: false, oneOfSeveral: false, others: [], theirRoad: road });
    const said = 'My I-485 interview is on February 10';
    const out = await prepareAction('updateCase', { caseId: ID, i485InterviewDate: '2027-02-10' }, 't', said, { words: said, whoseFrom: said });
    expect(out).toMatchObject({ kind: 'answer', response: { changed: false, theirOwnCase: { caseId: road.caseId } } });
  });
});
