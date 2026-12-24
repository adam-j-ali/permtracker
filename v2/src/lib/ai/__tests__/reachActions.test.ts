/**
 * The assistant's changes that start an email, bring someone else to a case or make a file: nothing is written or sent
 * before the yes, an address comes only from the person's own words, and the page's own functions decide who may be
 * written to.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchQuery = vi.fn();
const fetchMutation = vi.fn();
const fetchAction = vi.fn();
vi.mock('server-only', () => ({}));
vi.mock('convex/nextjs', () => ({
  fetchQuery: (...a: unknown[]) => fetchQuery(...a),
  fetchMutation: (...a: unknown[]) => fetchMutation(...a),
  fetchAction: (...a: unknown[]) => fetchAction(...a),
}));
vi.mock('@/lib/sentry', () => ({ captureError: vi.fn() }));

import { api } from '@convex/_generated/api';
import { getFunctionName } from 'convex/server';
import { ConvexError } from 'convex/values';
import { downloadIn } from '@/lib/cases/exportLink';
import { createTools } from '@/app/api/chat/create-tools';
import { hashAction, prepareAction, runAction, type ActionTool } from '../caseActions';
import { typedAddresses } from '../reachActions';

const name = (fn: unknown) => getFunctionName(fn as never);
const ID = 'k577zsgc2hqkypgjp070hhnh458g4dyg';
const DOL = 'G-100-25324-425560';
const RECEIPT = 'IOE0000000001';
const EMAIL = 'sam@example.com';
const OWN = 'owner@example.com';

const caseDoc = (extra: Record<string, unknown> = {}) => ({
  _id: ID,
  employerName: 'Acme Corp',
  beneficiaryIdentifier: '',
  positionTitle: 'Engineer',
  caseStatus: 'eta9089',
  progressStatus: 'working',
  caseNumber: DOL,
  updatedAt: 1000,
  ...extra,
});

const receipts = (state = 'off', extra: Record<string, unknown> = {}) => ({
  verified: true,
  canWatch: true,
  email: OWN,
  followed: [],
  receipts: [{ caseId: ID, field: 'i140ReceiptNumber', form: 'I-140', receipt: RECEIPT, watch: { state } }],
  ...extra,
});

/** What the server answers, over an open switch and one plain case. */
function server(over: [unknown, unknown][] = []) {
  const answers: [unknown, unknown][] = [
    ...over,
    [api.cases.get, caseDoc()],
    [api.chatConfirmations.invitesOpen, true],
    [api.users.currentUserProfile, {}],
    [api.emailPrefs.mine, { caseAlerts: [] }],
    [api.caseReceipts.forCase, receipts()],
    [api.cases.listFilteredIds, [ID]],
    [api.reminderRecipients.forCase, { email: EMAIL, status: 'confirmed' }],
  ];
  fetchQuery.mockImplementation(async (fn: unknown) => {
    const hit = answers.find(([ref]) => name(ref) === name(fn));
    if (!hit) throw new Error(`unexpected query ${name(fn)}`);
    if (hit[1] instanceof Error) throw hit[1];
    return hit[1];
  });
}
const ran = () => [...fetchMutation.mock.calls, ...fetchAction.mock.calls].map((c) => [name(c[0]), c[1]]);

beforeEach(() => {
  for (const f of [fetchQuery, fetchMutation, fetchAction]) f.mockReset();
  server();
});

describe('nothing is sent before the yes', () => {
  const asks: [ActionTool, Record<string, unknown>][] = [
    ['followCase', { caseId: ID, follow: false }],
    ['followReceipt', { caseId: ID, follow: true }],
    ['exportCases', {}],
    ['addReminderRecipient', { caseId: ID, email: EMAIL }],
    ['removeReminderRecipient', { caseId: ID }],
    ['inviteClient', { caseId: ID, email: EMAIL }],
  ];

  type Tools = Record<string, { execute: (p: unknown, o: unknown) => Promise<Record<string, unknown>> }>;
  const said = `follow, export, remind and invite ${EMAIL}`;
  const tools = (mode: 'confirm' | 'auto') => createTools('t', null, undefined, mode, undefined, 'managing', said) as unknown as Tools;

  beforeEach(() => server([[api.cases.get, caseDoc({ i140ReceiptNumber: RECEIPT })]]));

  it.each(asks)('%s records its card and nothing else', async (tool, params) => {
    const out = await tools('confirm')[tool]!.execute(params, { toolCallId: 'c1' });
    expect(out.requiresPermission, JSON.stringify(out)).toBe(true);
    expect(ran().map(([fn]) => fn)).toEqual([name(api.chatConfirmations.issue)]);
    // The card says how to take it back, or that nothing changes.
    expect(JSON.stringify(out.preview)).toMatch(/undo it|Nothing on your cases changes/);
  });

  it.each(['addReminderRecipient', 'removeReminderRecipient', 'inviteClient'] as const)('%s asks in auto mode too', async (tool) => {
    const out = await tools('auto')[tool]!.execute({ caseId: ID, email: EMAIL }, { toolCallId: 'c1' });
    expect(out.requiresPermission).toBe(true);
    expect(ran().map(([fn]) => fn)).toEqual([name(api.chatConfirmations.issue)]);
  });
});

describe("someone else's address", () => {
  const both = ['addReminderRecipient', 'inviteClient'] as const;

  it('is read whole from what the person typed', () => {
    expect([...typedAddresses(`Invite <Sam@Example.com>, or "pat.o'neil@example.org". Thanks`)]).toEqual([EMAIL, "pat.o'neil@example.org"]);
    expect(typedAddresses('mailto:sam@example.com').has(EMAIL)).toBe(true);
    expect(typedAddresses('no address here @ all').size).toBe(0);
    expect([...typedAddresses('‘sam@example.com’!!! or a@' + '!'.repeat(200_000) + 'x')]).toEqual([EMAIL]);
  });

  it.each(both)('%s shows it in full, on the card', async (tool) => {
    const plan = await prepareAction(tool, { caseId: ID, email: EMAIL }, 't', `please add ${EMAIL}`);
    if (plan.kind !== 'plan') throw new Error(JSON.stringify(plan));
    expect(plan.description).toContain(EMAIL);
    expect(plan.changes[0]).toContain(EMAIL);
    expect(plan.args).toEqual({ caseId: ID, email: EMAIL });
  });

  it.each(both)("%s makes no card for one the person didn't type", async (tool) => {
    // On the case, a longer address that ends the same, two at once, and nothing typed at all.
    server([[api.cases.get, caseDoc({ notes: EMAIL })]]);
    for (const [email, said] of [
      [EMAIL, 'invite my client'],
      [EMAIL, `invite not-${EMAIL}`],
      [EMAIL, `invite ${EMAIL}.au`],
      [`${EMAIL}, pat@example.com`, `invite ${EMAIL}, pat@example.com`],
    ] as const) {
      const out = await prepareAction(tool, { caseId: ID, email }, 't', said);
      expect(out, `${email} / ${said}`).toMatchObject({ kind: 'answer', response: { needsInfo: true, changed: false } });
    }
  });

  it("never hands a saved recipient's address to the model", async () => {
    const plan = await prepareAction('removeReminderRecipient', { caseId: ID }, 't');
    expect(plan.kind).toBe('plan');
    expect(JSON.stringify(plan)).not.toContain(EMAIL);
  });
});

describe('who may be written to is the page’s own rule', () => {
  const REFUSAL = "We can't send an invitation to that address.";

  it("says the reminders' refusal in its own words", async () => {
    fetchMutation.mockResolvedValue({ ok: false, message: REFUSAL });
    expect(await runAction('addReminderRecipient', { caseId: ID, email: EMAIL }, 't')).toMatchObject({ ok: false, summary: REFUSAL });
    expect(ran()).toEqual([[name(api.reminderRecipients.invite), { caseId: ID, email: EMAIL }]]);
  });

  it("says a client invitation's refusal in its own words", async () => {
    fetchAction.mockResolvedValue({ ok: false, message: "Sharing your own case isn't available yet." });
    expect(await runAction('inviteClient', { caseId: ID, email: EMAIL }, 't')).toMatchObject({ ok: false, summary: "Sharing your own case isn't available yet." });
    expect(ran()).toEqual([[name(api.clientCaseLinks.invite), { caseId: ID, email: EMAIL }]]);
  });

  it("doesn't say an invitation went when its email didn't, or that nothing happened when nobody knows", async () => {
    fetchAction.mockResolvedValue({ ok: true, sent: false });
    expect(await runAction('inviteClient', { caseId: ID, email: EMAIL }, 't')).toMatchObject({ ok: false, summary: expect.stringMatching(/couldn't be sent/) });
    fetchAction.mockRejectedValue(new Error('socket hang up'));
    expect(await runAction('inviteClient', { caseId: ID, email: EMAIL }, 't')).toMatchObject({ ok: false, summary: expect.stringMatching(/couldn't tell whether/) });
    fetchAction.mockRejectedValue(new ConvexError('Not yours.'));
    await expect(runAction('inviteClient', { caseId: ID, email: EMAIL }, 't')).rejects.toThrow();
  });

  it('while the switch is off, makes no card and runs none left from before', async () => {
    server([[api.chatConfirmations.invitesOpen, false]]);
    for (const tool of ['addReminderRecipient', 'removeReminderRecipient', 'inviteClient'] as const) {
      expect((await prepareAction(tool, { caseId: ID, email: EMAIL }, 't', EMAIL)).kind, tool).toBe('answer');
      expect((await runAction(tool, { caseId: ID, email: EMAIL }, 't')).ok, tool).toBe(false);
    }
    expect(ran()).toEqual([]);
  });
});

describe('followCase', () => {
  it('has nothing to follow on the sample case, with no DOL number, or with the account switched off', async () => {
    for (const over of [
      [[api.cases.get, caseDoc({ isSample: true })]],
      [[api.cases.get, caseDoc({ caseNumber: undefined })]],
      [[api.cases.get, caseDoc({ watchEnabled: false })], [api.users.currentUserProfile, { watchSavedCases: false }]],
      [[api.cases.get, caseDoc()]],
    ] as [unknown, unknown][][]) {
      server(over);
      expect((await prepareAction('followCase', { caseId: ID, follow: true }, 't')).kind).toBe('answer');
    }
  });

  it('says no email goes out when status emails are off', async () => {
    server([[api.cases.get, caseDoc({ watchEnabled: false })], [api.users.currentUserProfile, { emailStatusUpdates: false }]]);
    expect(JSON.stringify(await prepareAction('followCase', { caseId: ID, follow: true }, 't'))).toMatch(/No email goes out/);
  });

  it('stops the separate email on the same number too, and changes nothing when it can’t read whether there is one', async () => {
    const alert = { id: 'a1', caseNumber: DOL, active: true, confirmed: true };
    server([[api.emailPrefs.mine, { caseAlerts: [{ ...alert, id: 'a0', caseNumber: 'G-100-25324-000001' }, alert] }]]);
    expect(await runAction('followCase', { caseId: ID, follow: false }, 't')).toMatchObject({ ok: true });
    expect(ran()).toEqual([
      [name(api.cases.setWatchEnabled), { id: ID, enabled: false }],
      [name(api.emailPrefs.turnOffMine), { kind: 'case', id: 'a1' }],
    ]);
    fetchMutation.mockClear();
    server([[api.emailPrefs.mine, new Error('down')]]);
    await expect(runAction('followCase', { caseId: ID, follow: false }, 't')).rejects.toThrow();
    expect(ran()).toEqual([]);
  });
});

describe('followReceipt', () => {
  const held = (extra: Record<string, unknown> = {}) => [api.cases.get, caseDoc({ i140ReceiptNumber: RECEIPT, ...extra })] as [unknown, unknown];

  it("never names a receipt the person's own page keeps to itself", async () => {
    server([[api.cases.get, caseDoc({ caseBasis: 'tps', i821ReceiptNumber: 'IOE0000000002' })]]);
    for (const receipt of [undefined, 'IOE0000000002', 'I-821']) {
      const out = await prepareAction('followReceipt', { caseId: ID, receipt, follow: true }, 't');
      expect(out.kind).toBe('answer');
      expect(JSON.stringify(out)).not.toMatch(/821|IOE|tps/i);
    }
  });

  it('asks which one when a case holds two, and finds one by its form', async () => {
    server([held({ i485ReceiptNumber: 'IOE0000000003' })]);
    expect(await prepareAction('followReceipt', { caseId: ID, follow: true }, 't')).toMatchObject({ kind: 'answer', response: { needsInfo: true } });
    expect(await prepareAction('followReceipt', { caseId: ID, receipt: 'i-140', follow: true }, 't')).toMatchObject({ kind: 'plan', args: { field: 'i140ReceiptNumber', receipt: RECEIPT } });
  });

  it('says a confirmation email comes first for an address not proved yet', async () => {
    server([held(), [api.caseReceipts.forCase, receipts('off', { verified: false })]]);
    expect(JSON.stringify(await prepareAction('followReceipt', { caseId: ID, follow: true }, 't'))).toMatch(/asking you to confirm/);
  });

  it('starts nothing when the number changed while the card waited', async () => {
    server([held({ i140ReceiptNumber: 'IOE0000000009' })]);
    const out = await runAction('followReceipt', { caseId: ID, field: 'i140ReceiptNumber', receipt: RECEIPT, follow: true }, 't');
    expect(out.ok).toBe(false);
    expect(ran()).toEqual([]);
  });

  it("keeps the account's own address out of what the model reads", async () => {
    server([held()]);
    fetchMutation.mockResolvedValue({ state: 'on', message: `We'll email ${OWN}` });
    const plan = await prepareAction('followReceipt', { caseId: ID, follow: true }, 't');
    const done = await runAction('followReceipt', { caseId: ID, field: 'i140ReceiptNumber', receipt: RECEIPT, follow: true }, 't');
    expect(done.ok).toBe(true);
    expect(JSON.stringify([plan, done])).not.toContain(OWN);
  });
});

describe('exportCases', () => {
  it('names each filter, says how many cases, and keeps their rows out of the chat', async () => {
    server([[api.cases.listFilteredIds, [ID, 'k2']]]);
    const plan = await prepareAction('exportCases', { status: 'closed', searchQuery: ' Acme ', format: 'json' }, 't');
    if (plan.kind !== 'plan') throw new Error('expected a plan');
    expect(plan.description).toBe('Make a JSON file of 2 cases');
    expect(plan.changes).toEqual(expect.arrayContaining(['Stage: Closed', 'Matching: "Acme"']));
    expect(plan.args).toEqual({ format: 'json', status: 'closed', searchQuery: 'Acme', activeOnly: false });
    expect(JSON.stringify(plan)).not.toContain('k2');
  });

  it('links to a file on the same filters, closed cases left out unless asked for', async () => {
    const out = await runAction('exportCases', { format: 'csv', kind: 'h1b', activeOnly: true }, 't');
    const link = downloadIn(out.result);
    expect(link?.href).toBe('/api/chat/export-cases?kind=h1b&format=csv');
    expect(fetchQuery.mock.calls.at(-1)![1]).toEqual({ kind: 'h1b', activeOnly: true });
    expect(ran()).toEqual([]);
  });

  it('makes no file of nothing, and no link to anywhere else', async () => {
    server([[api.cases.listFilteredIds, []]]);
    expect((await prepareAction('exportCases', {}, 't')).kind).toBe('answer');
    expect(downloadIn({ download: { href: 'https://example.com/x', label: 'x' } })).toBeNull();
  });
});

it('two addresses are two cards', () => {
  expect(hashAction('inviteClient', { caseId: ID, email: EMAIL })).not.toBe(hashAction('inviteClient', { caseId: ID, email: 'pat@example.com' }));
});
