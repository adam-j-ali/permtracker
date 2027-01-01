/**
 * The assistant's spouse's or child's case and a client's suggested date: nothing is saved before the yes, and the
 * model reads a step and a day, never the address a client was invited at.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchQuery = vi.fn();
const fetchMutation = vi.fn();
vi.mock('server-only', () => ({}));
vi.mock('convex/nextjs', () => ({
  fetchQuery: (...a: unknown[]) => fetchQuery(...a),
  fetchMutation: (...a: unknown[]) => fetchMutation(...a),
  fetchAction: vi.fn(),
}));
vi.mock('@/lib/sentry', () => ({ captureError: vi.fn() }));

import { api } from '@convex/_generated/api';
import { getFunctionName } from 'convex/server';
import { createTools } from '@/app/api/chat/create-tools';
import { prepareAction, runAction } from '../caseActions';

const name = (fn: unknown) => getFunctionName(fn as never);
const ID = 'k577zsgc2hqkypgjp070hhnh458g4dyg';
const EMAIL = 'sam@example.com';
let HERE: { _id: string; householdRole?: string }[] = [];
const WAITING = [{ linkId: 'm177zsgc2hqkypgjp070hhnh458g4dyc', email: EMAIL, dates: [{ field: 'i485ReceiptDate', date: '2026-11-02' }] }];

beforeEach(() => {
  fetchQuery.mockReset();
  fetchMutation.mockReset();
  HERE = [];
  fetchQuery.mockImplementation(async (fn: unknown) => {
    if (name(fn) === name(api.cases.get)) return { _id: ID, employerName: 'Acme Corp', updatedAt: 1000 };
    if (name(fn) === name(api.chatCaseData.queryCases)) return { cases: HERE, count: HERE.length };
    if (name(fn) === name(api.suggestedDates.isOpen)) return true;
    if (name(fn) === name(api.suggestedDates.forFirm)) return WAITING;
    throw new Error(`unexpected query ${name(fn)}`);
  });
});

type Tools = Record<string, { execute: (p: unknown, o: unknown) => Promise<Record<string, unknown>> }>;
const tools = (side: 'waiting' | 'managing') =>
  createTools('t', null, undefined, 'confirm', undefined, side, 'add my spouse, a suggested date') as unknown as Tools;
const issued = () => fetchMutation.mock.calls.map((c) => name(c[0]));

describe("a family member's case", () => {
  it('asks whether they are on the petition before any card', async () => {
    const plan = await prepareAction('startFamilyCase', { whose: 'spouse' }, 't');
    expect(plan).toMatchObject({ kind: 'answer', response: { needsInfo: true } });
  });

  it("says a spouse's case is already here, and starts a second only when asked for one", async () => {
    HERE = [{ _id: ID, householdRole: 'spouse' }];
    const ask = (words: string) => prepareAction('startFamilyCase', { whose: 'spouse', onMyPetition: true }, 't', words, { words });
    expect(await ask("Add my spouse's case, on my petition")).toMatchObject({ kind: 'answer', response: { needsInfo: true, alreadyHere: [{ caseId: ID }] } });
    expect(await ask("Add a second case for my spouse")).toMatchObject({ kind: 'plan' });
  });

  it('records a card and starts nothing until the yes', async () => {
    const out = await tools('waiting').startFamilyCase!.execute({ whose: 'child', onMyPetition: true }, { toolCallId: 'c1' });
    expect(out.requiresPermission, JSON.stringify(out)).toBe(true);
    expect(issued()).toEqual([name(api.chatConfirmations.issue)]);
    fetchMutation.mockResolvedValue({ caseId: ID });
    expect((await runAction('startFamilyCase', { whose: 'child', onMyPetition: true }, 't')).ok).toBe(true);
    expect(fetchMutation.mock.calls.at(-1)![1]).toEqual({ whose: 'child', derivative: true });
  });

  it('is offered to a person waiting, and a suggested date only to a case manager', () => {
    expect(tools('waiting').answerSuggestedDate).toBeUndefined();
    expect(tools('managing').startFamilyCase).toBeUndefined();
  });
});

describe("a client's suggested date", () => {
  it('lists what waits by step and day, without the address', async () => {
    const plan = await prepareAction('answerSuggestedDate', { caseId: ID }, 't');
    expect(plan).toMatchObject({ kind: 'answer' });
    expect(JSON.stringify(plan)).toContain('November 2, 2026');
    expect(JSON.stringify(plan)).not.toContain(EMAIL);
  });

  it('records a card and adds nothing until the yes', async () => {
    const out = await tools('managing').answerSuggestedDate!.execute({ caseId: ID, add: true }, { toolCallId: 'c1' });
    expect(out.requiresPermission, JSON.stringify(out)).toBe(true);
    expect(issued()).toEqual([name(api.chatConfirmations.issue)]);
    expect(JSON.stringify(out)).not.toContain(EMAIL);
  });
});
