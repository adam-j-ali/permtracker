/**
 * The assistant and the five days decided after a filing is in (convex/lib/laterDecisions.ts): it writes one through the
 * same card as any other date, none while the switch is off, and none on a case whose kind is the person's own business,
 * where it says where the day is entered and never what's there.
 */
import { getFunctionName } from 'convex/server';
import { changeText } from '../actionBase';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ open: true }));
const fetchQuery = vi.fn();
const fetchMutation = vi.fn();
vi.mock('convex/nextjs', () => ({ fetchQuery: (...a: unknown[]) => fetchQuery(...a), fetchMutation: (...a: unknown[]) => fetchMutation(...a) }));
vi.mock('@convex/lib/laterDecisions', async (original) => ({
  ...(await original<object>()),
  get LATER_DECISIONS_OPEN() {
    return state.open;
  },
}));

import { LATER_DECISION_FIELDS, LATER_DECISION_LABELS } from '@convex/lib/laterDecisions';
import { PERSONAL_ONLY_BASES } from '@convex/lib/perm/greenCard';
import type { UpdateCaseInput } from '../tools';

const ID = 'k577zsgc2hqkypgjp070hhnh458g4dyg';
const DAY = '2026-12-01';
let held: Record<string, unknown>;
let errors: string[];

beforeEach(() => {
  state.open = true;
  vi.resetModules();
  errors = [];
  held = { _id: ID, employerName: 'Acme', positionTitle: 'Engineer', caseStatus: 'i140', progressStatus: 'approved', i140ApprovalDate: '2026-06-01', updatedAt: 1 };
  fetchQuery.mockReset().mockImplementation(async (fn: never) =>
    getFunctionName(fn) === 'cases:previewUpdate'
      ? { valid: errors.length === 0, errors, caseStatus: 'i140', progressStatus: 'working', stageFollowsDates: true }
      : held,
  );
  fetchMutation.mockReset().mockImplementation(async (_fn: unknown, args: object) => {
    held = { ...held, ...args, caseStatus: 'i140', progressStatus: 'working' };
  });
});

/** What the model sent, read by the tool's own schema, then prepared as the chat prepares it. */
async function asked(sent: object) {
  const [{ prepareUpdateCase, runAction }, { UpdateCaseInputSchema }] = await Promise.all([import('../caseActions'), import('../tools')]);
  const params = UpdateCaseInputSchema.parse({ caseId: ID, ...sent }) as UpdateCaseInput;
  return { plan: await prepareUpdateCase(params, 't'), runAction, prepare: (p: object) => prepareUpdateCase({ caseId: ID, ...p } as UpdateCaseInput, 't') };
}
const words = (x: unknown) => JSON.stringify(x);

describe('while they can be kept', () => {
  it('puts one on a card in the case page\'s words, and saves it only when the card runs', async () => {
    const { plan, runAction } = await asked({ petitionRevokedDate: DAY });
    expect(plan).toMatchObject({ kind: 'plan', toolName: 'updateCase', args: { id: ID, petitionRevokedDate: DAY } });
    if (plan.kind !== 'plan') return;
    expect(plan.changes.map(changeText)).toEqual(['Approval revoked: Dec 1, 2026 (none before)', expect.stringMatching(/^Stage: .*approved.* to /)]);
    expect(fetchMutation).not.toHaveBeenCalled();
    const done = await runAction('updateCase', plan.args, 't');
    expect(done.ok).toBe(true);
    expect(done.summary).toContain('Approval revoked: Dec 1, 2026');
  });

  it('takes each on a case that can have it, and refuses it on one that can\'t', async () => {
    for (const f of LATER_DECISION_FIELDS) {
      const h2 = f === 'h2PetitionDenialDate';
      held = { ...held, caseType: h2 ? 'h2b' : 'green-card' };
      const { plan } = await asked({ [f]: DAY });
      expect(plan.kind === 'plan' && changeText(plan.changes[0]!), f).toBe(`${LATER_DECISION_LABELS[f]}: Dec 1, 2026 (none before)`);
      if (f === 'petitionRevokedDate') continue;
      held = { ...held, caseType: h2 ? 'green-card' : 'h2b' };
      expect(words((await asked({ [f]: DAY })).plan), f).toContain("doesn't hold that day");
    }
  });

  it.each([...PERSONAL_ONLY_BASES])('on a %s case it says where to enter it, never what\'s there or what kind of case it is', async (caseBasis) => {
    for (const f of LATER_DECISION_FIELDS) {
      held = { ...held, caseBasis, [f]: '2026-11-17' };
      for (const sent of [{ [f]: DAY }, { [f]: '2026-11-17' }, { clearFields: [f] }]) {
        const { plan } = await asked(sent);
        expect(plan).toMatchObject({ kind: 'answer', response: { changed: false, message: expect.stringContaining("the case's own page") } });
        expect(words(plan)).not.toMatch(/Nov|11-17|asyl|TPS|DACA|N-400|I-751|O-1|H-4|K-1|OPT/i);
      }
    }
    expect(fetchMutation).not.toHaveBeenCalled();
  });

  it('never describes such a day by the rule another date breaks', async () => {
    held = { ...held, caseBasis: 'asylum', eadDenialDate: '2026-11-17' };
    errors = ["[V-LDC-02] eadDenialDate: This can't be before the day the work permit was filed"];
    const { plan } = await asked({ eadFilingDate: '2026-12-05' });
    expect(plan.kind).toBe('answer');
    expect(words(plan)).not.toMatch(/denied|denial|before the day|work permit/i);
  });

  it('is told how each is recorded, and that a day it can\'t see isn\'t a no', async () => {
    const { buildSystemPrompt } = await import('../system-prompt');
    for (const side of ['waiting', 'managing'] as const) {
      const said = buildSystemPrompt(side);
      for (const f of LATER_DECISION_FIELDS) expect(said, f).toContain(f);
      expect(said).toMatch(/15 days to appeal, 18 when/);
      expect(said).toMatch(/The same goes for the day USCIS revoked/);
    }
  });
});

describe('while the switch is off', () => {
  beforeEach(() => {
    state.open = false;
  });

  it('is never offered one, and writes none it\'s handed', async () => {
    const { UpdateCaseInputSchema } = await import('../tools');
    expect(LATER_DECISION_FIELDS.filter((f) => f in UpdateCaseInputSchema.shape)).toEqual([]);
    expect(UpdateCaseInputSchema.safeParse({ caseId: ID, clearFields: ['petitionRevokedDate'] }).success).toBe(false);
    for (const f of LATER_DECISION_FIELDS) {
      const { prepare } = await asked({});
      expect(await prepare({ [f]: DAY })).toMatchObject({ kind: 'answer', response: { changed: false, message: expect.stringContaining("can't be kept on a case yet") } });
    }
    expect((await import('../system-prompt')).buildSystemPrompt('managing')).not.toMatch(/petitionRevokedDate|revoked an approval/);
  });
});
