/**
 * Two changes a person makes on a case page, asked for in the chat: a spouse's or child's case started beside their
 * own, and a date a client suggested on a shared case, added or left out. Each runs the page's own mutation, so every
 * rule the page holds holds here, and each shows its card first.
 */

import { fetchMutation, fetchQuery } from 'convex/nextjs';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { GREEN_CARD_FIELD_LABELS } from '@convex/lib/perm/greenCard';
import { longDate } from '@convex/lib/months';
import { badId, caseLabel, CONVEX_ID, outcome, type ActionOutcome, type Args, type Prepared } from './actionBase';
import { isAnswer, say, theCase } from './reachActions';
import { asksAsIfNone } from './theirWords';
import type { AnswerSuggestedDateInput, StartFamilyCaseInput } from './tools';

/** The two H-4 cases, as the card names them. */
const H4_CASE = { workPermit: 'H-4 work permit', status: 'H-4 status' } as const;

/** The cases already here for a spouse, or for children. */
async function alreadyHere(whose: StartFamilyCaseInput['whose'], token: string): Promise<{ caseId: unknown }[]> {
  const { cases } = await fetchQuery(api.chatCaseData.queryCases, { fields: ['householdRole'] }, { token });
  return (cases as Args[]).filter((c) => c.householdRole === whose).map((c) => ({ caseId: c._id }));
}

/** `newest` is the person's newest message: asked for a spouse's case as if there were none, it's told of the one here. */
export async function prepareStartFamilyCase(params: StartFamilyCaseInput, token: string, newest = ''): Promise<Prepared> {
  if (params.mainCaseId !== undefined && !CONVEX_ID.test(params.mainCaseId)) return badId('case');
  const who = params.whose;
  const here = await alreadyHere(who, token);
  if (who === 'spouse' && here.length > 0 && asksAsIfNone(newest)) {
    return say("Nothing was started: a case for their spouse is already here. Tell them so and offer to open it. Start another only if they say they want a second one.", {
      needsInfo: true,
      alreadyHere: here,
    });
  }
  if (params.onMyPetition === undefined && params.h4 === undefined) {
    return say(
      `Ask whether the ${who} is on their petition (the same category and priority date) or has a case of their own, then ask for the case again.`,
      { needsInfo: true },
    );
  }
  return {
    kind: 'plan',
    toolName: 'startFamilyCase',
    args: { ...params },
    description: `Start a case for your ${who}${params.h4 ? ` (${H4_CASE[params.h4]})` : ''}, linked to yours`,
    changes: [
      `A new case for your ${who} shows beside yours. You fill in its dates and numbers on its page.`,
      ...(here.length > 0 ? [`You already have ${here.length === 1 ? 'a case' : `${here.length} cases`} for a ${who} here. This adds one more.`] : []),
      'To undo it, delete the new case.',
    ],
  };
}

export async function runStartFamilyCase(args: Args, token: string): Promise<ActionOutcome> {
  const { caseId } = await fetchMutation(
    api.myRoad.start,
    {
      whose: args.whose as 'spouse' | 'child',
      ...(args.mainCaseId ? { mainCaseId: args.mainCaseId as Id<'cases'> } : {}),
      derivative: args.onMyPetition === true,
      ...(args.h4 ? { h4: true, statusOnly: args.h4 === 'status' } : {}),
    },
    { token },
  );
  return outcome(true, `Started a case for your ${args.whose}. Open it to fill in its dates.`, { caseId, action: 'family_case_started' });
}

/**
 * A client's suggested dates: with no answer (`add`) it lists what waits, by step and day, never the client's address;
 * with one, a card adds it or leaves it out.
 */
export async function prepareAnswerSuggestedDate(params: AnswerSuggestedDateInput, token: string): Promise<Prepared> {
  if (!(await fetchQuery(api.suggestedDates.isOpen, {}, { token }))) return say("Clients can't suggest dates yet.");
  const c = await theCase(params.caseId, token);
  if (isAnswer(c)) return c;
  const waiting = (await fetchQuery(api.suggestedDates.forFirm, { caseId: c._id }, { token })).flatMap((link) =>
    link.dates.map((d) => ({ linkId: link.linkId, field: d.field, date: d.date })),
  );
  if (waiting.length === 0) return say('No suggested date is waiting on this case.');
  const listed = waiting.map((w) => `${GREEN_CARD_FIELD_LABELS[w.field]}: ${longDate(w.date)}`);
  if (params.add === undefined) return say(`Waiting: ${listed.join('; ')}. Ask whether to add each one or not.`);
  const matches = waiting.filter((w) => !params.field || w.field === params.field);
  if (matches.length !== 1) {
    return say(`Ask which one they mean. Waiting: ${listed.join('; ')}.`, { needsInfo: true });
  }
  const { linkId, field, date } = matches[0]!;
  const step = GREEN_CARD_FIELD_LABELS[field];
  return {
    kind: 'plan',
    toolName: 'answerSuggestedDate',
    args: { linkId, field, date, add: params.add, caseId: c._id },
    description: params.add ? `Add ${step} ${longDate(date)} to ${caseLabel(c)}` : `Leave out the suggested ${step} on ${caseLabel(c)}`,
    changes: [params.add ? 'The date is saved on the case, under the same checks as typing it.' : 'The case doesn\'t change. Your client sees it wasn\'t added.'],
    caseId: c._id,
    caseUpdatedAt: c.updatedAt,
  };
}

export async function runAnswerSuggestedDate(args: Args, token: string): Promise<ActionOutcome> {
  const r = await fetchMutation(
    api.suggestedDates.answer,
    { linkId: args.linkId as Id<'clientCaseLinks'>, field: args.field as AnswerSuggestedDateInput['field'] & string, date: args.date as string, add: args.add === true },
    { token },
  );
  return r.ok
    ? outcome(true, args.add ? 'Added the date to the case.' : "Left it out. The case didn't change.", { caseId: args.caseId, action: 'suggested_date_answered' })
    : outcome(false, r.message, { caseId: args.caseId });
}
