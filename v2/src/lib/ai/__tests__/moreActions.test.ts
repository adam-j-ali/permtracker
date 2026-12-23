/**
 * Five actions the assistant gained: cases added from DOL numbers, what a green card road is toward, a document's
 * category, the recruitment step it proves, and the settings its tool missed. Each goes through the card, keeps the
 * page's own rules, and never touches what the page wouldn't.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchQuery = vi.fn();
const fetchMutation = vi.fn();
vi.mock('server-only', () => ({}));
vi.mock('convex/nextjs', () => ({
  fetchQuery: (...a: unknown[]) => fetchQuery(...a),
  fetchMutation: (...a: unknown[]) => fetchMutation(...a),
}));
vi.mock('@/lib/sentry', () => ({ captureError: vi.fn() }));
const readDolRecord = vi.fn();
vi.mock('@/lib/db/dolRecord', () => ({ readDolRecord: (...a: unknown[]) => readDolRecord(...a) }));

import { api } from '@convex/_generated/api';
import { getFunctionName } from 'convex/server';
import { PERSONAL_ONLY_BASES } from '@convex/lib/perm/greenCard';
import { prepareAction, runAction } from '../caseActions';
import { requiresConfirmation } from '../tool-permissions';
import { SetRoadGoalInputSchema, UpdateSettingsInputSchema } from '../tools';

const is = (fn: unknown, ref: unknown) => getFunctionName(fn as never) === getFunctionName(ref as never);
const ID = 'k577zsgc2hqkypgjp070hhnh458g4dyg';
const HELD = 'G-100-25324-425560';
const NEW = 'G-100-25325-100001';

const caseDoc = (extra: Record<string, unknown> = {}) => ({
  _id: ID,
  _creationTime: 1,
  employerName: 'Acme Corp',
  beneficiaryIdentifier: '',
  positionTitle: 'Engineer',
  caseStatus: 'pwd',
  progressStatus: 'working',
  documents: [],
  updatedAt: 1000,
  ...extra,
});

function queries(answers: [unknown, unknown][]) {
  fetchQuery.mockImplementation(async (fn: unknown) => {
    const hit = answers.find(([ref]) => is(fn, ref));
    if (!hit) throw new Error(`unexpected query ${getFunctionName(fn as never)}`);
    return hit[1];
  });
}

beforeEach(() => {
  fetchQuery.mockReset();
  fetchMutation.mockReset();
  readDolRecord.mockReset();
});

it('every new change shows its card first', () => {
  for (const t of ['addCasesByNumber', 'setRoadGoal', 'labelDocument', 'updateSettings']) expect(requiresConfirmation(t, 'confirm'), t).toBe(true);
});

describe('addCasesByNumber', () => {
  const found = (n: string) => ({
    record: { caseNumber: n, employer: 'Globex', title: 'Analyst', filed: '2025-11-21', decided: '2026-10-01', outcome: 'CERTIFIED' },
    fromDol: true,
  });
  const base = (held: string[] = [HELD]): [unknown, unknown][] => [
    [api.cases.numbersHeld, held],
    [api.myRoad.cw1CasesOpen, false],
    [api.cases.previewCreate, { valid: true, errors: [], caseStatus: 'i140', progressStatus: 'working' }],
  ];

  it("fills each case from DOL's record and leaves out a number already on a case", async () => {
    queries(base());
    readDolRecord.mockImplementation(async (n: string) => found(n));
    const plan = await prepareAction('addCasesByNumber', { text: `${HELD}, ${NEW}` }, 't');
    if (plan.kind !== 'plan') throw new Error('expected a plan');
    expect(readDolRecord.mock.calls.map((c) => c[0])).toEqual([NEW]);
    expect(plan.args.cases).toEqual([
      { caseNumber: NEW, eta9089CaseNumber: NEW, eta9089FilingDate: '2025-11-21', eta9089CertificationDate: '2026-10-01', employerName: 'Globex', positionTitle: 'Analyst' },
    ]);
    expect(plan.changes.join('\n')).toContain(HELD);
  });

  it("says DOL's record couldn't be read, never that DOL hasn't listed the number", async () => {
    queries(base([]));
    readDolRecord.mockRejectedValue(new Error('down'));
    const out = await prepareAction('addCasesByNumber', { text: NEW }, 't');
    expect(JSON.stringify(out)).toMatch(/couldn't be read/);
    expect(JSON.stringify(out)).not.toMatch(/hasn't listed/);
    readDolRecord.mockResolvedValue({ record: { caseNumber: NEW, filed: '2025-11-21' }, fromDol: false });
    const none = await prepareAction('addCasesByNumber', { text: NEW }, 't');
    expect(none.kind).toBe('answer');
    expect(JSON.stringify(none)).toMatch(/hasn't listed/);
  });

  it("proposes no case whose dates break the form's rules", async () => {
    queries([[api.cases.previewCreate, { valid: false, errors: ['[V-ETA-01] bad'], caseStatus: 'pwd', progressStatus: 'working' }], ...base([])]);
    readDolRecord.mockResolvedValue(found(NEW));
    expect((await prepareAction('addCasesByNumber', { text: NEW }, 't')).kind).toBe('answer');
  });

  it('adds nothing twice when a number landed on a case while the card waited', async () => {
    queries(base([NEW]));
    const out = await runAction('addCasesByNumber', { cases: [{ caseNumber: NEW, employerName: 'Globex', positionTitle: '' }] }, 't');
    expect(fetchMutation).not.toHaveBeenCalled();
    expect(out.ok).toBe(false);
  });

  it('counts what was added and names what was refused', async () => {
    queries(base([]));
    fetchMutation.mockResolvedValueOnce(ID).mockRejectedValueOnce(new Error('no'));
    const out = await runAction('addCasesByNumber', { cases: [{ caseNumber: NEW, employerName: 'Globex' }, { caseNumber: HELD, employerName: 'Acme' }] }, 't');
    expect(out.result).toMatchObject({ success: false, successCount: 1 });
    expect(out.summary).toContain(HELD);
  });
});

describe('setRoadGoal', () => {
  it('takes no kind the assistant never reads, and never the H-1B choice that removes an empty road', () => {
    for (const goal of [...PERSONAL_ONLY_BASES, 'h1b']) expect(SetRoadGoalInputSchema.safeParse({ caseId: ID, goal }).success, goal).toBe(false);
    for (const goal of ['perm', 'niw', 'eb1a', 'family']) expect(SetRoadGoalInputSchema.safeParse({ caseId: ID, goal }).success, goal).toBe(true);
  });

  it("changes only the person's own road, and none with a step filled in", async () => {
    queries([[api.cases.get, caseDoc()]]);
    expect((await prepareAction('setRoadGoal', { caseId: ID, goal: 'niw' }, 't')).kind).toBe('answer');
    queries([[api.cases.get, caseDoc({ ownRoad: true, i140FilingDate: '2026-01-02' })]]);
    expect((await prepareAction('setRoadGoal', { caseId: ID, goal: 'niw' }, 't')).kind).toBe('answer');
    queries([[api.cases.get, caseDoc({ ownRoad: true })]]);
    expect(await prepareAction('setRoadGoal', { caseId: ID, goal: 'niw' }, 't')).toMatchObject({ kind: 'plan', args: { goal: 'niw', caseId: ID }, caseId: ID });
  });

  it('never names the kind of a road the assistant may not read', async () => {
    queries([[api.cases.get, caseDoc({ ownRoad: true, caseBasis: 'asylum', i589FilingDate: '2026-01-02' })]]);
    expect(JSON.stringify(await prepareAction('setRoadGoal', { caseId: ID, goal: 'perm' }, 't'))).not.toMatch(/asylum|589/i);
  });

  it("passes on the page's own refusal", async () => {
    fetchMutation.mockResolvedValue({ ok: false, message: 'This case already has a step filled in.' });
    expect(await runAction('setRoadGoal', { caseId: ID, goal: 'niw' }, 't')).toMatchObject({ ok: false, summary: 'This case already has a step filled in.' });
  });
});

describe('labelDocument', () => {
  const docs = [
    { id: 'd1', name: 'Sunday ad.pdf', category: 'general', url: 'x', storageId: 's1', uploadedAt: '2026-05-01' },
    { id: 'd2', name: 'scan.pdf', category: 'general', url: 'x', uploadedAt: '2026-05-01' },
    { id: 'd3', name: 'scan.pdf', category: 'pwd', url: 'x', uploadedAt: '2026-06-01' },
  ];
  const withDocs = (extra = {}) => queries([[api.cases.get, caseDoc({ documents: docs, sundayAdFirstDate: '2026-04-05', ...extra })]]);

  it('files the one document named, and asks when two share the name', async () => {
    withDocs();
    expect(await prepareAction('labelDocument', { caseId: ID, documentName: 'sunday ad.pdf', category: 'recruitment' }, 't')).toMatchObject({
      kind: 'plan',
      args: { caseId: ID, documentId: 'd1', category: 'recruitment' },
    });
    expect((await prepareAction('labelDocument', { caseId: ID, documentName: 'scan.pdf', category: 'general' }, 't')).kind).toBe('answer');
    expect((await prepareAction('labelDocument', { caseId: ID, documentName: 'nothing.pdf', category: 'general' }, 't')).kind).toBe('answer');
  });

  it("files a document under a step only when the case has that step", async () => {
    withDocs();
    expect(await prepareAction('labelDocument', { caseId: ID, documentName: 'Sunday ad.pdf', step: 'sunday_ad_1' }, 't')).toMatchObject({ kind: 'plan', args: { step: 'sunday_ad_1' } });
    expect((await prepareAction('labelDocument', { caseId: ID, documentName: 'Sunday ad.pdf', step: 'job_fair' }, 't')).kind).toBe('answer');
    expect((await prepareAction('labelDocument', { caseId: ID, documentName: 'Sunday ad.pdf', step: 'sunday_ad_1', category: 'pwd' }, 't')).kind).toBe('answer');
  });

  it('runs the label alone, and never sends where the file is kept', async () => {
    withDocs({ documents: [{ ...docs[0], step: 'sunday_ad_1', category: 'recruitment' }] });
    const out = await runAction('labelDocument', { caseId: ID, documentId: 'd1', step: 'sunday_ad_1' }, 't');
    expect(fetchMutation.mock.calls).toHaveLength(1);
    expect(is(fetchMutation.mock.calls[0]![0], api.documents.setDocumentStep)).toBe(true);
    expect(out.ok).toBe(true);
    expect(JSON.stringify(out)).not.toContain('s1"');
  });
});

describe('the settings it can change', () => {
  it('takes the other calendar dates and the mask, and nothing that starts an email, closes a case or names a kind it never reads', () => {
    const keys = Object.keys(UpdateSettingsInputSchema.shape.settings.shape);
    for (const k of ['calendarSyncI140', 'calendarSyncRfe', 'calendarSyncRfi', 'calendarSyncRecruitment', 'calendarSyncFilingWindow', 'calendarSyncBiometrics', 'calendarSyncInterviews', 'calendarSyncWorkVisa', 'calendarSyncEadAp', 'privacyModeEnabled']) expect(keys).toContain(k);
    for (const k of ['emailWeeklyDigest', 'watchSavedCases', 'autoDeadlineEnforcementEnabled', 'calendarSyncHearings', 'calendarSyncN400', 'calendarSyncOpt']) expect(keys).not.toContain(k);
  });

  it("won't turn a kind of date on with no calendar to send it to, as Settings won't", async () => {
    queries([[api.users.currentUserProfile, { googleCalendarConnected: false }]]);
    expect((await prepareAction('updateSettings', { settings: { calendarSyncI140: true } }, 't')).kind).toBe('answer');
    queries([[api.users.currentUserProfile, { googleCalendarConnected: true, calendarSyncEnabled: false }]]);
    expect((await prepareAction('updateSettings', { settings: { calendarSyncI140: true } }, 't')).kind).toBe('answer');
    queries([[api.users.currentUserProfile, { googleCalendarConnected: true, calendarSyncEnabled: true }]]);
    expect(await prepareAction('updateSettings', { settings: { calendarSyncI140: true } }, 't')).toMatchObject({ kind: 'plan', args: { calendarSyncI140: true } });
  });
});
