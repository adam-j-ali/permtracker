/**
 * The assistant's changes that take something back: a deleted case restored, a bulletin alert switched, a client's link
 * ended or sent again. Nothing runs before the yes, another account's record gets no card and its refusal is passed on,
 * and the model never reads an address or a bulletin line the person didn't type.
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
import { createTools } from '@/app/api/chat/create-tools';
import { prepareAction, runAction, type ActionTool } from '../caseActions';

const name = (fn: unknown) => getFunctionName(fn as never);
const ID = 'k577zsgc2hqkypgjp070hhnh458g4dyg';
const LOG = 'j977zsgc2hqkypgjp070hhnh458g4dya';
const LOG2 = 'j977zsgc2hqkypgjp070hhnh458g4dyb';
const LINK = 'm177zsgc2hqkypgjp070hhnh458g4dyc';
const EMAIL = 'sam@example.com';
const OWN = 'owner@example.com';

const MAIN = 'k577zsgc2hqkypgjp070hhnh458g4dmm';
const caseDoc = { _id: ID, employerName: 'Acme Corp', positionTitle: 'Engineer', caseStatus: 'i140', progressStatus: 'working', updatedAt: 1000 };
const deleted = (auditLogId: string, employerName: string) => ({
  auditLogId,
  employerName,
  positionTitle: 'Engineer',
  beneficiaryIdentifier: null,
  whose: null,
  // 9:30 PM Eastern on the 20th, already the 21st in UTC.
  deletedAt: Date.UTC(2026, 11, 21, 2, 30),
  restoreBy: 0,
});
const link = (extra: Record<string, unknown> = {}) => ({ linkId: LINK, status: 'invited', email: EMAIL, canResend: true, ...extra });
const alert = (state: string) => ({ line: { category: 'EB2', country: 'india' }, state });

const row = (caseId: string, named: string, role: 'spouse' | 'child' | null) => ({ caseId, name: named, role, receipts: [{ form: 'I-485', receipt: 'IOE0000000011' }] });
const family = (extra: Record<string, unknown> = {}) => ({ isMain: true, main: row(MAIN, 'Acme Corp', null), members: [], candidates: [{ caseId: ID, name: 'Robin' }], ...extra });

function server(over: [unknown, unknown][] = []) {
  const answers: [unknown, unknown][] = [
    ...over,
    [api.cases.get, caseDoc],
    [api.chatConfirmations.invitesOpen, true],
    [api.caseRestore.listRecentlyDeleted, { cases: [deleted(LOG, 'Acme Corp'), deleted(LOG2, 'Beta LLC')], more: false }],
    [api.caseBulletinAlert.get, alert('off')],
    [api.clientCaseLinks.forCase, [link()]],
    [api.households.forCase, family()],
  ];
  fetchQuery.mockImplementation(async (fn: unknown) => {
    const hit = answers.find(([ref]) => name(ref) === name(fn));
    if (!hit) throw new Error(`unexpected query ${name(fn)}`);
    return hit[1];
  });
}
const ran = () => [...fetchMutation.mock.calls, ...fetchAction.mock.calls].map((c) => [name(c[0]), c[1]]);

beforeEach(() => {
  for (const f of [fetchQuery, fetchMutation, fetchAction]) f.mockReset();
  server();
});

type Tools = Record<string, { execute: (p: unknown, o: unknown) => Promise<Record<string, unknown>> }>;
const tools = (mode: 'confirm' | 'auto') => createTools('t', null, undefined, mode, undefined, 'managing', 'undo the delete, bulletin alert, share, link my spouse') as unknown as Tools;

describe('nothing changes before the yes', () => {
  it.each([
    ['restoreCase', { name: 'acme' }],
    ['setBulletinAlert', { caseId: ID, on: true }],
    ['linkFamilyCase', { caseId: ID, mainCaseId: MAIN, role: 'spouse' }],
    ['changeClientLink', { caseId: ID, change: 'end' }],
    ['changeClientLink', { caseId: ID, change: 'resend' }],
  ])('%s records its card and nothing else', async (tool, params) => {
    const out = await tools('confirm')[tool]!.execute(params, { toolCallId: 'c1' });
    expect(out.requiresPermission, JSON.stringify(out)).toBe(true);
    expect(JSON.stringify(out.preview)).toMatch(/undo it/);
    expect(ran().map(([fn]) => fn)).toEqual([name(api.chatConfirmations.issue)]);
  });

  it.each(['end', 'resend'])('a client link asks in auto mode too (%s)', async (change) => {
    const out = await tools('auto').changeClientLink!.execute({ caseId: ID, change }, { toolCallId: 'c1' });
    expect(out.requiresPermission).toBe(true);
    expect(ran().map(([fn]) => fn)).toEqual([name(api.chatConfirmations.issue)]);
  });
});

describe('restoreCase', () => {
  it('restores the one case the words name, on its Eastern day', async () => {
    const plan = await prepareAction('restoreCase', { name: 'acme engineer' }, 't');
    expect(plan).toMatchObject({ kind: 'plan', args: { auditLogId: LOG }, description: expect.stringMatching(/Acme Corp.*December 20, 2026/) });
    fetchMutation.mockResolvedValue(ID);
    expect(await runAction('restoreCase', { auditLogId: LOG }, 't')).toMatchObject({ ok: true, result: { caseId: ID } });
    expect(ran()).toEqual([[name(api.caseRestore.restoreDeleted), { auditLogId: LOG }]]);
  });

  it('asks which one when several match, then takes the id it gave', async () => {
    expect(await prepareAction('restoreCase', {}, 't')).toMatchObject({
      kind: 'answer',
      response: { needsInfo: true, deleted: [{ deletedId: LOG, deletedOn: '2026-12-20' }, { deletedId: LOG2 }] },
    });
    expect(await prepareAction('restoreCase', { deletedId: LOG2 }, 't')).toMatchObject({ kind: 'plan', args: { auditLogId: LOG2 } });
  });

  it("makes no card for a case that isn't in the account's own list, and passes the refusal on", async () => {
    for (const params of [{ deletedId: LINK }, { deletedId: 'x' }, { name: 'gamma' }]) {
      expect((await prepareAction('restoreCase', params, 't')).kind).toBe('answer');
    }
    fetchMutation.mockRejectedValue(new ConvexError("That deleted case isn't in your account."));
    await expect(runAction('restoreCase', { auditLogId: LINK }, 't')).rejects.toThrow(/isn't in your account/);
  });
});

describe('setBulletinAlert', () => {
  it("switches it both ways and never says the account's address or the line", async () => {
    const on = await prepareAction('setBulletinAlert', { caseId: ID, on: true }, 't');
    expect(on).toMatchObject({ kind: 'plan', args: { caseId: ID, on: true } });
    fetchMutation.mockResolvedValue({ state: 'on', message: `We'll email ${OWN} when this line moves in a new bulletin.` });
    const done = await runAction('setBulletinAlert', { caseId: ID, on: true }, 't');
    expect(done.ok).toBe(true);
    expect(JSON.stringify([on, done])).not.toMatch(/owner@|india|EB2/);
    server([[api.caseBulletinAlert.get, alert('on')]]);
    fetchMutation.mockResolvedValue({ state: 'off', message: 'off' });
    expect((await prepareAction('setBulletinAlert', { caseId: ID, on: false }, 't')).kind).toBe('plan');
    expect((await runAction('setBulletinAlert', { caseId: ID, on: false }, 't')).ok).toBe(true);
    expect(ran().map(([, a]) => a)).toEqual([{ caseId: ID, enabled: true }, { caseId: ID, enabled: false }]);
  });

  it("makes no card for another account's case, a case with no line, or an alert already as asked", async () => {
    for (const [over, on] of [
      [[api.cases.get, null], true],
      [[api.caseBulletinAlert.get, null], true],
      [[api.caseBulletinAlert.get, { line: null, state: 'off' }], true],
      [[api.caseBulletinAlert.get, alert('on')], true],
      [[api.caseBulletinAlert.get, alert('pending')], true],
      [[api.caseBulletinAlert.get, alert('off')], false],
    ] as [[unknown, unknown], boolean][]) {
      server([over]);
      expect((await prepareAction('setBulletinAlert', { caseId: ID, on }, 't')).kind).toBe('answer');
    }
  });

  it('says a refusal in its own words, and never as done', async () => {
    fetchMutation.mockResolvedValue({ state: 'off', message: 'Too many confirmation emails today.' });
    expect(await runAction('setBulletinAlert', { caseId: ID, on: true }, 't')).toMatchObject({ ok: false, summary: 'Too many confirmation emails today.' });
    fetchMutation.mockRejectedValue(new ConvexError("That case wasn't found."));
    await expect(runAction('setBulletinAlert', { caseId: ID, on: true }, 't')).rejects.toThrow(/wasn't found/);
  });
});

describe('linkFamilyCase', () => {
  const ask = (params: Record<string, unknown>) => prepareAction('linkFamilyCase', { caseId: ID, ...params }, 't');

  it('links a case with the page’s own function, and never shows the model a receipt', async () => {
    const plan = await ask({ mainCaseId: MAIN, role: 'spouse' });
    expect(plan).toMatchObject({ kind: 'plan', args: { caseId: ID, mainCaseId: MAIN, role: 'spouse' }, description: "Link Robin to Acme Corp as the spouse's case" });
    expect(JSON.stringify(plan)).not.toContain('IOE');
    fetchMutation.mockResolvedValue({ ok: true });
    expect((await runAction('linkFamilyCase', { caseId: ID, mainCaseId: MAIN, role: 'spouse' }, 't')).ok).toBe(true);
    expect(ran()).toEqual([['households:link', { caseId: ID, mainCaseId: MAIN, role: 'spouse' }]]);
  });

  it('takes a linked case out, and nothing when it isn’t linked', async () => {
    expect((await ask({})).kind).toBe('answer');
    server([[api.households.forCase, family({ isMain: false, members: [row(ID, 'Robin', 'child')], candidates: [] })]]);
    expect(await ask({})).toMatchObject({ kind: 'plan', args: { caseId: ID }, description: 'Unlink Robin from Acme Corp' });
    fetchMutation.mockResolvedValue(null);
    await runAction('linkFamilyCase', { caseId: ID }, 't');
    expect(ran()).toEqual([['households:unlink', { caseId: ID }]]);
  });

  it('makes no card for a case that isn’t yours or can’t be linked', async () => {
    server([[api.households.forCase, null]]);
    expect((await ask({ mainCaseId: MAIN, role: 'child' })).kind).toBe('answer');
    expect((await ask({})).kind).toBe('answer');
    server([[api.households.forCase, family({ candidates: [] })]]);
    expect((await ask({ mainCaseId: MAIN, role: 'child' })).kind).toBe('answer');
    server();
    expect((await ask({ mainCaseId: MAIN })).kind).toBe('answer');
    expect((await ask({ mainCaseId: 'nope', role: 'child' })).kind).toBe('answer');
  });

  it('never links a spouse to a K-1, whose visa covers only children', async () => {
    server([[api.cases.get, { ...caseDoc, _id: MAIN, caseBasis: 'k1' }]]);
    expect((await ask({ mainCaseId: MAIN, role: 'spouse' })).kind).toBe('answer');
    expect((await ask({ mainCaseId: MAIN, role: 'child' })).kind).toBe('plan');
  });

  it('passes the page’s refusal on, and another account’s too', async () => {
    fetchMutation.mockResolvedValue({ ok: false, message: 'Both cases have to be yours.' });
    expect(await runAction('linkFamilyCase', { caseId: ID, mainCaseId: MAIN, role: 'child' }, 't')).toMatchObject({ ok: false, summary: 'Both cases have to be yours.' });
  });
});

describe('changeClientLink', () => {
  const ask = (params: Record<string, unknown>, said = '') => prepareAction('changeClientLink' as ActionTool, { caseId: ID, ...params }, 't', said);

  it("shows the client's address only when the person typed it here", async () => {
    expect(JSON.stringify(await ask({ change: 'end' }))).not.toContain(EMAIL);
    expect(await ask({ change: 'end', email: EMAIL })).toMatchObject({ kind: 'answer', response: { needsInfo: true } });
    expect(await ask({ change: 'end', email: EMAIL }, `stop sharing with ${EMAIL}`)).toMatchObject({ kind: 'plan', description: expect.stringContaining(EMAIL) });
  });

  it('asks which person when there are two, without naming either', async () => {
    server([[api.clientCaseLinks.forCase, [link(), link({ linkId: LOG, email: 'pat@example.com', status: 'accepted' })]]]);
    const out = await ask({ change: 'end' });
    expect(out).toMatchObject({ kind: 'answer', response: { needsInfo: true } });
    expect(JSON.stringify(out)).not.toContain('@');
  });

  it("makes no card for another account's case, an ended link, or a resend the page wouldn't offer", async () => {
    for (const [over, change] of [
      [[api.cases.get, null], 'end'],
      [[api.clientCaseLinks.forCase, []], 'end'],
      [[api.clientCaseLinks.forCase, [link({ status: 'ended', email: null })]], 'end'],
      [[api.clientCaseLinks.forCase, [link({ status: 'accepted' })]], 'resend'],
      [[api.clientCaseLinks.forCase, [link({ canResend: false })]], 'resend'],
    ] as [[unknown, unknown], string][]) {
      server([over]);
      expect((await ask({ change })).kind).toBe('answer');
    }
  });

  it("uses the page's own functions and repeats their refusal", async () => {
    await runAction('changeClientLink', { caseId: ID, linkId: LINK, change: 'end' }, 't');
    fetchAction.mockResolvedValue({ ok: false, message: "That invitation isn't waiting anymore." });
    expect(await runAction('changeClientLink', { caseId: ID, linkId: LINK, change: 'resend' }, 't')).toMatchObject({ ok: false, summary: "That invitation isn't waiting anymore." });
    expect(ran()).toEqual([
      [name(api.clientCaseLinks.end), { linkId: LINK }],
      [name(api.clientCaseLinks.resend), { linkId: LINK }],
    ]);
    fetchAction.mockRejectedValue(new Error('socket hang up'));
    expect(await runAction('changeClientLink', { caseId: ID, linkId: LINK, change: 'resend' }, 't')).toMatchObject({ ok: false, summary: expect.stringMatching(/couldn't tell whether/) });
    fetchMutation.mockRejectedValue(new ConvexError("That link isn't one of yours."));
    await expect(runAction('changeClientLink', { caseId: ID, linkId: LINK, change: 'end' }, 't')).rejects.toThrow(/isn't one of yours/);
  });

  it('while the switch is off, makes no card and runs none left from before', async () => {
    server([[api.chatConfirmations.invitesOpen, false]]);
    for (const change of ['end', 'resend']) {
      expect((await ask({ change })).kind).toBe('answer');
      expect((await runAction('changeClientLink', { caseId: ID, linkId: LINK, change }, 't')).ok).toBe(false);
    }
    expect(ran()).toEqual([]);
  });
});
