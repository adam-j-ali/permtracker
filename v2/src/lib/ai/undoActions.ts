/**
 * The assistant's changes that take something back or change what was started on a case's own page: a deleted case
 * brought back, a case's visa bulletin alert turned on or off, a client's link ended or its invitation sent again, and
 * a spouse's or child's case linked to the main applicant's or unlinked.
 * Prepared and run the way caseActions.ts says.
 *
 * Whose case, alert or link it is gets decided by the page's own functions (caseRestore.restoreDeleted,
 * caseBulletinAlert.set, clientCaseLinks.end and resend, households.link and unlink), which refuse another account's. What the model reads back
 * never holds the account's own address, a client's address the person didn't type here, or a case's bulletin line.
 */

import { fetchAction, fetchMutation, fetchQuery } from 'convex/nextjs';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { INVITE_DAYS } from '@convex/lib/clientCaseLinks';
import { DELETED_CASE_DAYS } from '@convex/lib/deletedCases';
import { normaliseRecipientEmail } from '@convex/lib/reminderRecipients';
import { easternDay } from '@convex/lib/time';
import { longDate } from '@convex/lib/months';
import { badId, caseLabel, CONVEX_ID, notFound, outcome, type ActionOutcome, type Args, type Prepared } from './actionBase';
import { invitesOpen, isAnswer, say, send, theCase, typedAddresses } from './reachActions';
import type { ChangeClientLinkInput, LinkFamilyCaseInput, RestoreCaseInput, SetBulletinAlertInput } from './tools';

// =============================================================================
// A deleted case
// =============================================================================

/** The most deleted cases named in one answer; a longer list is Settings' own. */
const NAMED_AT_MOST = 8;

const WHERE_DELETED = 'Recently deleted in Settings, under Support';

export async function prepareRestoreCase(params: RestoreCaseInput, token: string): Promise<Prepared> {
  if (params.deletedId !== undefined && !CONVEX_ID.test(params.deletedId)) return badId('deleted case');
  const { cases, more } = await fetchQuery(api.caseRestore.listRecentlyDeleted, { now: Date.now() }, { token });
  if (cases.length === 0) return say(`There's no deleted case to restore. A deleted case can be restored for ${DELETED_CASE_DAYS} days.`);

  const label = (c: (typeof cases)[number]) => caseLabel({ ...c, beneficiaryIdentifier: c.beneficiaryIdentifier ?? undefined });
  const words = (params.name ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const found = params.deletedId
    ? cases.filter((c) => c.auditLogId === params.deletedId)
    : cases.filter((c) => words.every((w) => label(c).toLowerCase().includes(w)));
  if (found.length === 0) {
    return say(`No case deleted in the last ${DELETED_CASE_DAYS} days matches that.${more ? ' There are more than I can look through here.' : ''} The whole list is under ${WHERE_DELETED}.`);
  }
  if (found.length > 1) {
    return say('More than one deleted case matches. Ask which one, then send its deletedId.', {
      needsInfo: true,
      deleted: found.slice(0, NAMED_AT_MOST).map((c) => ({ deletedId: c.auditLogId, case: label(c), deletedOn: easternDay(c.deletedAt) })),
      ...(found.length > NAMED_AT_MOST || more ? { more: `The whole list is under ${WHERE_DELETED}.` } : {}),
    });
  }
  const c = found[0]!;
  return {
    kind: 'plan',
    toolName: 'restoreCase',
    args: { auditLogId: c.auditLogId },
    description: `Restore ${label(c)}, deleted ${longDate(easternDay(c.deletedAt))}`,
    changes: [
      'It comes back as a new case with its dates, notes and stage.',
      "Its documents, its recruitment log and the employer's FEIN were erased when it was deleted, so they don't come back.",
      'To undo it, delete the case again.',
    ],
  };
}

export async function runRestoreCase(args: Args, token: string): Promise<ActionOutcome> {
  const caseId = await fetchMutation(api.caseRestore.restoreDeleted, { auditLogId: args.auditLogId as Id<'auditLogs'> }, { token });
  return outcome(true, 'The case is back, with its dates, notes and stage.', { caseId, action: 'case_restored' });
}

// =============================================================================
// A case's visa bulletin alert
// =============================================================================

const NO_LINE = "This case doesn't name a visa bulletin line with an alert. Its Green card tab says what's missing.";

export async function prepareSetBulletinAlert(params: SetBulletinAlertInput, token: string): Promise<Prepared> {
  const c = await theCase(params.caseId, token);
  if (isAnswer(c)) return c;
  if (c.isSample === true) return say("The sample case isn't real, so there's no alert to change.");
  const alert = await fetchQuery(api.caseBulletinAlert.get, { caseId: c._id }, { token });
  if (!alert) return notFound();
  if (!alert.line) return say(NO_LINE);
  if (params.on && alert.state === 'on') return say('The visa bulletin alert is already on for this case.', { on: true });
  if (params.on && alert.state === 'pending') {
    return say("The alert is waiting for the link in the confirmation email sent to the account's own address.", { on: false });
  }
  if (!params.on && alert.state === 'off') return say("There's no visa bulletin alert on for this case.", { on: false });
  return {
    kind: 'plan',
    toolName: 'setBulletinAlert',
    args: { caseId: c._id, on: params.on },
    description: `Turn ${params.on ? 'on' : 'off'} the visa bulletin alert for ${caseLabel(c)}`,
    changes: params.on
      ? [
          "An email goes to your account's own address when this case's line moves in a new visa bulletin, and to no one else.",
          "If that address isn't confirmed yet, one email asks you to confirm it first.",
          'To undo it, ask me to turn the alert off, or use the link in any of those emails.',
        ]
      : [
          "The emails about this case's visa bulletin line stop. Another case of yours on the same line shares the alert, so it stops there too.",
          'To undo it, ask me to turn it on again.',
        ],
    caseId: c._id,
  };
}

export async function runSetBulletinAlert(args: Args, token: string): Promise<ActionOutcome> {
  const caseId = args.caseId as Id<'cases'>;
  const enabled = args.on === true;
  const r = await fetchMutation(api.caseBulletinAlert.set, { caseId, enabled }, { token });
  const extra = { caseId, action: enabled ? 'bulletin_alert_on' : 'bulletin_alert_off' };
  if (!enabled) return outcome(r.state === 'off', r.state === 'off' ? 'The visa bulletin alert is off.' : "The alert didn't turn off. Its switch is on the case's Green card tab.", extra);
  if (r.state === 'on') return outcome(true, "The visa bulletin alert is on. Your account's own address gets an email when this case's line moves.", extra);
  if (r.state === 'pending') return outcome(true, "Almost there: the alert starts once you press the link in the confirmation email sent to your account's own address.", extra);
  // The page's own refusal, unless it names the address.
  return outcome(false, r.message.includes('@') ? "The alert didn't turn on. Its switch is on the case's Green card tab." : r.message, extra);
}

// =============================================================================
// A family's cases, linked
// =============================================================================

export async function prepareLinkFamilyCase(params: LinkFamilyCaseInput, token: string): Promise<Prepared> {
  if (!CONVEX_ID.test(params.caseId) || (params.mainCaseId !== undefined && !CONVEX_ID.test(params.mainCaseId))) return badId('case');
  const caseId = params.caseId as Id<'cases'>;
  const view = await fetchQuery(api.households.forCase, { caseId: (params.mainCaseId as Id<'cases'> | undefined) ?? caseId }, { token });
  if (!view) return notFound();

  if (params.mainCaseId === undefined) {
    const linked = view.members.find((m) => m.caseId === caseId);
    if (!linked) return say("That case isn't linked to a main applicant's case, so there's nothing to unlink. Each linked case is unlinked on its own.");
    return {
      kind: 'plan',
      toolName: 'linkFamilyCase',
      args: { caseId },
      description: `Unlink ${linked.name} from ${view.main.name}`,
      changes: ['The two cases stop showing together. Nothing saved in either one changes.', 'To undo it, link them again.'],
      caseId,
    };
  }

  if (!params.role) return say("Ask whether it's the spouse's case or a child's, then ask for the link again.", { needsInfo: true });
  if (!view.isMain) return say(`That case is itself linked to ${view.main.name}. Link the new one to ${view.main.name} instead.`);
  const other = view.candidates.find((c) => c.caseId === caseId);
  if (!other) {
    return say(
      view.members.some((m) => m.caseId === caseId)
        ? 'Those two cases are linked already.'
        : "That case can't be linked to this one from here. The main applicant's case page lists the ones that can be.",
    );
  }
  const main = await theCase(params.mainCaseId, token);
  if (isAnswer(main)) return main;
  // A K-1 brings children on a K-2 (8 CFR 214.2(k)(3)), never a spouse.
  if (main.caseBasis === 'k1' && params.role === 'spouse') return say("A K-1 case can have only a child's case linked to it.");
  return {
    kind: 'plan',
    toolName: 'linkFamilyCase',
    args: { caseId, mainCaseId: params.mainCaseId, role: params.role },
    description: `Link ${other.name} to ${view.main.name} as the ${params.role}'s case`,
    changes: ['The two cases show together on both pages. Each keeps its own dates, receipts and alerts.', 'To undo it, ask me to unlink it.'],
    caseId,
  };
}

export async function runLinkFamilyCase(args: Args, token: string): Promise<ActionOutcome> {
  const caseId = args.caseId as Id<'cases'>;
  if (args.mainCaseId === undefined) {
    await fetchMutation(api.households.unlink, { caseId }, { token });
    return outcome(true, 'Unlinked. The case stands on its own again.', { caseId, action: 'family_case_unlinked' });
  }
  const r = await fetchMutation(
    api.households.link,
    { caseId, mainCaseId: args.mainCaseId as Id<'cases'>, role: args.role === 'spouse' ? 'spouse' : 'child' },
    { token },
  );
  return r.ok ? outcome(true, 'Linked. The two cases show together now.', { caseId, action: 'family_case_linked' }) : outcome(false, r.message, { caseId });
}

// =============================================================================
// A client's link
// =============================================================================

const ON_THE_PAGE = "I can't change who sees a case yet. It's on the case's own page.";

export async function prepareChangeClientLink(params: ChangeClientLinkInput, token: string, said: string): Promise<Prepared> {
  if (!(await invitesOpen(token))) return say(ON_THE_PAGE);
  const c = await theCase(params.caseId, token);
  if (isAnswer(c)) return c;
  const live = (await fetchQuery(api.clientCaseLinks.forCase, { caseId: c._id }, { token })).filter((l) => l.status !== 'ended');
  if (live.length === 0) return say("No one is invited to this case, and no one else can see it.");
  // An address narrows it only when the person typed it here, and only then is it on the card.
  const asked = params.email ? normaliseRecipientEmail(params.email) : null;
  const typed = asked && typedAddresses(said).has(asked) ? asked : null;
  if (params.email && !typed) {
    return say("The person has to type that email address in this chat themselves. Ask them for it, and don't suggest one.", { needsInfo: true });
  }
  const matches = typed ? live.filter((l) => l.email === typed) : live;
  if (matches.length === 0) return say('No one with that address is invited to this case.');
  if (matches.length > 1) {
    return say(`${matches.length} people are invited to this case or can see it. Ask the person to type the email address they mean.`, { needsInfo: true });
  }
  const link = matches[0]!;
  const who = typed ?? 'the person you invited';
  const accepted = link.status === 'accepted';

  if (params.change === 'resend') {
    if (accepted) return say('They accepted the invitation already, so there is nothing to send again.');
    if (!link.canResend) return say('That invitation was sent twice already, the most one invitation sends. End it and invite them again.');
    return {
      kind: 'plan',
      toolName: 'changeClientLink',
      args: { caseId: c._id, linkId: link.linkId, change: 'resend' },
      description: `Send the invitation to see ${caseLabel(c)} again, to ${who}`,
      changes: [
        `One more email goes to ${typed ?? 'the address you invited'} now, with a new link that works for ${INVITE_DAYS} days. The link in the first email stops working.`,
        "To undo it, end the invitation. The email can't be called back once it's sent.",
      ],
      permissionType: 'confirm',
      caseId: c._id,
      caseUpdatedAt: c.updatedAt,
    };
  }
  return {
    kind: 'plan',
    toolName: 'changeClientLink',
    args: { caseId: c._id, linkId: link.linkId, change: 'end' },
    description: accepted ? `Stop sharing ${caseLabel(c)} with ${who}` : `End the invitation to see ${caseLabel(c)} sent to ${who}`,
    changes: [
      accepted ? 'The case leaves their account at once, and the alerts they turned on for it stop.' : 'The link in the invitation stops working.',
      'To undo it, invite them again with their address. That sends a new email.',
    ],
    caseId: c._id,
  };
}

export async function runChangeClientLink(args: Args, token: string): Promise<ActionOutcome> {
  if (!(await invitesOpen(token))) return outcome(false, ON_THE_PAGE);
  const caseId = args.caseId as Id<'cases'>;
  const linkId = args.linkId as Id<'clientCaseLinks'>;
  if (args.change !== 'resend') {
    await fetchMutation(api.clientCaseLinks.end, { linkId }, { token });
    return outcome(true, "Ended. Their link doesn't work anymore, and the case isn't in their account.", { caseId, action: 'client_link_ended' });
  }
  const r = await send(() => fetchAction(api.clientCaseLinks.resend, { linkId }, { token }));
  if ('summary' in r) return r;
  if (!r.ok) return outcome(false, r.message, { caseId });
  if (!r.sent) return outcome(false, "The invitation's email couldn't be sent. The case's page offers to send it again.", { caseId });
  return outcome(true, "The invitation went out again. The case's page shows when they accept.", { caseId, action: 'client_invited_again' });
}
