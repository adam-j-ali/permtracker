/**
 * The assistant's changes that start or stop an email, bring someone else to a case, or hand over a file: following a
 * case at DOL, following a USCIS receipt, the case list as a download, the second person on a case's reminders, and an
 * invitation to see a case. Prepared and run the way caseActions.ts says.
 *
 * Two rules hold for the ones that write to someone else:
 *
 * - the address is one the person typed in this chat. It's looked for in their own words here, so an address the model
 *   found on a case, on the web or made up gets no card;
 * - who may be written to is decided by the page's own functions (reminderRecipients.invite, clientCaseLinks.invite):
 *   the account's role, its daily limits, a confirmed address, the refusal list. This file asks them and repeats their
 *   answer.
 *
 * What the model reads back never holds the account's own address or a saved recipient's: a card says "your account's
 * own address".
 */

import { fetchAction, fetchMutation, fetchQuery } from 'convex/nextjs';
import { ConvexError } from 'convex/values';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { receiptsOfCase, type CaseReceipt, type CaseReceiptField } from '@convex/lib/caseReceipts';
import { INVITE_DAYS as CLIENT_INVITE_DAYS } from '@convex/lib/clientCaseLinks';
import { formatCaseStatus, formatProgressStatus } from '@convex/lib/notificationHelpers';
import { withoutPersonalOnlyDetails } from '@convex/lib/perm/greenCard';
import { CASE_TYPE_LABELS } from '@convex/lib/perm/workVisa';
import { INVITE_DAYS, normaliseRecipientEmail, REMINDER_INVITES_PER_ADDRESS } from '@convex/lib/reminderRecipients';
import { watchedNumberOf } from '@convex/lib/watchedNumber';
import { caseListParams } from '@/lib/cases/caseListAddress';
import { EXPORT_CASES_PATH } from '@/lib/cases/exportLink';
import { normaliseFlagCaseNumber } from '@/lib/flagCaseNumber';
import { captureError } from '@/lib/sentry';
import {
  badId,
  caseLabel,
  CONVEX_ID,
  notFound,
  outcome,
  readCaseOrUnreadable,
  unreadable,
  UNREADABLE,
  type ActionOutcome,
  type Answer,
  type Args,
  type CaseDoc,
  type Prepared,
} from './actionBase';
import type { ExportCasesInput, FollowCaseInput, FollowReceiptInput, InviteInput, RemoveReminderRecipientInput } from './tools';

export const say = (message: string, more: Record<string, unknown> = {}): Answer => ({ kind: 'answer', response: { changed: false, message, ...more } });

/** The case a change is about, or the answer when there isn't one to change. */
export async function theCase(caseId: string, token: string): Promise<CaseDoc | Answer> {
  if (!CONVEX_ID.test(caseId)) return badId('case');
  const c = await readCaseOrUnreadable(caseId, token);
  if (c === UNREADABLE) return unreadable();
  return c ?? notFound();
}

export const isAnswer = (x: object): x is Answer => 'kind' in x && x.kind === 'answer';

// =============================================================================
// A case at DOL
// =============================================================================

/** The account's email alert on a DOL number, when it has one, by its row's id. */
async function dolAlertId(number: string, token: string): Promise<string | null> {
  const mail = await fetchQuery(api.emailPrefs.mine, {}, { token });
  return mail?.caseAlerts.find((a) => a.active && normaliseFlagCaseNumber(a.caseNumber)?.caseNumber === number)?.id ?? null;
}

export async function prepareFollowCase(params: FollowCaseInput, token: string): Promise<Prepared> {
  const c = await theCase(params.caseId, token);
  if (isAnswer(c)) return c;
  if (c.isSample === true) return say("The sample case isn't at DOL, so there's nothing to follow.");
  const number = watchedNumberOf(c);
  if (!number) return say('This case has no DOL case number saved, so there is nothing to follow at DOL yet. Add its number first.');

  if (params.follow) {
    const profile = await fetchQuery(api.users.currentUserProfile, {}, { token });
    if (profile?.watchSavedCases === false) {
      return say('Following saved cases at DOL is off for the whole account. It goes back on in Settings, under Notifications, and only the person can turn it on.');
    }
    if (c.watchEnabled !== false) return say('This case is already followed at DOL.', { following: true });
    return {
      kind: 'plan',
      toolName: 'followCase',
      args: { caseId: c._id, follow: true },
      description: `Follow ${caseLabel(c)} at DOL`,
      changes: [
        `When DOL changes the status of ${number}, you get a notification here.`,
        profile?.emailNotificationsEnabled === false || profile?.emailStatusUpdates === false
          ? "No email goes out: your status emails are off in Settings."
          : "An email goes to your account's own address too, and to no one else.",
        'To undo it, ask me to stop following the case, or turn off "Watch DOL" on its page.',
      ],
      caseId: c._id,
    };
  }

  const alert = await dolAlertId(number, token);
  if (c.watchEnabled === false && !alert) return say("This case isn't followed at DOL.", { following: false });
  return {
    kind: 'plan',
    toolName: 'followCase',
    args: { caseId: c._id, follow: false },
    description: `Stop following ${caseLabel(c)} at DOL`,
    changes: [
      `Notifications and emails about DOL's status for ${number} stop, and the case's page stops updating it.`,
      'To undo it, ask me to follow the case again, or turn on "Watch DOL" on its page.',
    ],
    caseId: c._id,
  };
}

export async function runFollowCase(args: Args, token: string): Promise<ActionOutcome> {
  const id = args.caseId as Id<'cases'>;
  const follow = args.follow === true;
  const extra = { caseId: id, action: follow ? 'case_followed' : 'case_unfollowed' };
  if (follow) {
    await fetchMutation(api.cases.setWatchEnabled, { id, enabled: true }, { token });
    return outcome(true, "Following it at DOL. You'll hear when its status changes.", extra);
  }
  // Both reads come before the first write: one that fails leaves everything as it was.
  const c = await fetchQuery(api.cases.get, { id }, { token });
  const number = c ? watchedNumberOf(c) : null;
  const alert = number ? await dolAlertId(number, token) : null;
  await fetchMutation(api.cases.setWatchEnabled, { id, enabled: false }, { token });
  if (alert) {
    try {
      await fetchMutation(api.emailPrefs.turnOffMine, { kind: 'case', id: alert }, { token });
    } catch (error) {
      captureError(error, { operation: 'ai.reachActions.followCase' });
      return outcome(false, "The notifications stopped, but the email alert on its number couldn't be turned off. Turn it off in Settings, under Notifications.", extra);
    }
  }
  return outcome(true, 'Stopped following it at DOL.', extra);
}

// =============================================================================
// A USCIS receipt
// =============================================================================

/** The receipts the assistant may read on a case: never one that would name a kind of case kept for its own page. */
function readableReceipts(c: CaseDoc): CaseReceipt[] {
  return receiptsOfCase(withoutPersonalOnlyDetails(c));
}

export async function prepareFollowReceipt(params: FollowReceiptInput, token: string): Promise<Prepared> {
  const c = await theCase(params.caseId, token);
  if (isAnswer(c)) return c;
  if (c.isSample === true) return say("The sample case's receipts aren't real, so there's nothing to follow.");
  const held = readableReceipts(c);
  if (held.length === 0) return say("There's no USCIS receipt number on this case that I can follow. Any receipt can be followed from the case's own page.");
  const asked = params.receipt?.toUpperCase().replace(/[^A-Z0-9*]/g, '') ?? '';
  const matches = asked ? held.filter((r) => r.receipt === asked || r.form.replace(/[^A-Z0-9]/gi, '').toUpperCase() === asked) : held;
  const shown = held.map((r) => ({ form: r.form, receipt: r.receipt }));
  if (matches.length === 0) return say("That receipt isn't on this case.", { receipts: shown });
  if (matches.length > 1) return say('This case holds more than one receipt. Ask which one.', { needsInfo: true, receipts: shown });
  const r = matches[0]!;

  const list = await fetchQuery(api.caseReceipts.forCase, { caseId: c._id }, { token });
  if (!list) return notFound();
  const state = list.receipts.find((x) => x.receipt === r.receipt)?.watch.state ?? 'off';
  const name = `the ${r.form} receipt ${r.receipt}`;

  if (params.follow) {
    if (!list.canWatch) return say('The account has no email address an alert can go to. Add one in Settings first.');
    if (state === 'on') return say('That receipt is already followed by email.', { following: true });
    return {
      kind: 'plan',
      toolName: 'followReceipt',
      args: { caseId: c._id, field: r.field, receipt: r.receipt, follow: true },
      description: `Follow ${name} on ${caseLabel(c)}`,
      changes: [
        list.verified
          ? "An email goes to your account's own address each time USCIS changes its status, and to no one else."
          : "One email goes to your account's own address, asking you to confirm it. After that, one goes there each time USCIS changes the status.",
        'To undo it, ask me to stop following the receipt, or use the link in any of those emails.',
      ],
      caseId: c._id,
    };
  }
  if (state === 'off') return say("That receipt isn't followed by email.", { following: false });
  return {
    kind: 'plan',
    toolName: 'followReceipt',
    args: { caseId: c._id, field: r.field, receipt: r.receipt, follow: false },
    description: `Stop following ${name} on ${caseLabel(c)}`,
    changes: ['The emails about its status stop. The receipt stays on the case.', 'To undo it, ask me to follow the receipt again.'],
    caseId: c._id,
  };
}

export async function runFollowReceipt(args: Args, token: string): Promise<ActionOutcome> {
  const caseId = args.caseId as Id<'cases'>;
  const field = args.field as CaseReceiptField;
  const receipt = String(args.receipt);
  if (args.follow !== true) {
    await fetchMutation(api.caseReceipts.stop, { receipt }, { token });
    return outcome(true, `Stopped the emails about ${receipt}.`, { caseId, action: 'receipt_unfollowed' });
  }
  // The number the card named, never another saved in its place while the card waited.
  const c = await fetchQuery(api.cases.get, { id: caseId }, { token });
  if (!c || !receiptsOfCase(c).some((r) => r.field === field && r.receipt === receipt)) {
    return outcome(false, "That receipt number isn't on the case anymore, so nothing was started.", { caseId });
  }
  const r = await fetchMutation(api.caseReceipts.watch, { caseId, field }, { token });
  const extra = { caseId, action: 'receipt_followed' };
  if (r.state === 'on') return outcome(true, `Following ${receipt}. Your account's own address gets an email when USCIS changes its status.`, extra);
  if (r.state === 'pending') return outcome(true, `Almost there: the alert for ${receipt} starts once you press the link in the confirmation email sent to your account's own address.`, extra);
  return outcome(false, r.message, extra);
}

// =============================================================================
// The case list as a file
// =============================================================================

/** The filters in words, the way the card names them. */
function filterLines(f: ExportCasesInput): string[] {
  const every = f.includeClosed === true || f.status === 'closed' || f.status === 'complete';
  return [
    ...(f.status ? [`Stage: ${f.status === 'closed' ? 'Closed' : f.status === 'complete' ? 'Complete' : formatCaseStatus(f.status)}`] : []),
    ...(f.progressStatus ? [`Progress: ${formatProgressStatus(f.progressStatus)}`] : []),
    ...(f.kind ? [`Kind: ${f.kind === 'work-visa' ? 'every work visa case' : CASE_TYPE_LABELS[f.kind]}`] : []),
    ...(f.searchQuery ? [`Matching: "${f.searchQuery}"`] : []),
    ...(f.favoritesOnly ? ['Bookmarked cases only'] : []),
    ...(f.status ? [] : [every ? 'Open, closed and completed cases' : 'Open cases only']),
  ];
}

function exportFilters(f: ExportCasesInput) {
  const { status, progressStatus, kind, favoritesOnly } = f;
  const searchQuery = f.searchQuery?.trim() || undefined;
  return {
    status,
    progressStatus,
    kind,
    searchQuery,
    favoritesOnly: favoritesOnly || undefined,
    activeOnly: !(f.includeClosed === true || status === 'closed' || status === 'complete'),
  };
}

const casesCount = (n: number) => `${n.toLocaleString('en-US')} case${n === 1 ? '' : 's'}`;

export async function prepareExportCases(params: ExportCasesInput, token: string): Promise<Prepared> {
  const filters = exportFilters(params);
  const ids = await fetchQuery(api.cases.listFilteredIds, filters, { token });
  const lines = filterLines({ ...params, searchQuery: filters.searchQuery });
  if (ids.length === 0) return say('No cases match those filters, so there is no file to make.', { filters: lines });
  const format = params.format === 'json' ? 'JSON' : 'CSV';
  return {
    kind: 'plan',
    toolName: 'exportCases',
    args: { format: params.format ?? 'csv', ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined)) },
    description: `Make a ${format} file of ${casesCount(ids.length)}`,
    changes: [
      ...lines,
      "You get a download link here. The file holds everything saved on those cases, and it isn't sent to anyone.",
      'Nothing on your cases changes.',
    ],
  };
}

export async function runExportCases(args: Args, token: string): Promise<ActionOutcome> {
  const { format, ...filters } = args as Args & ReturnType<typeof exportFilters> & { format: 'csv' | 'json' };
  const ids = await fetchQuery(api.cases.listFilteredIds, filters, { token });
  if (ids.length === 0) return outcome(false, 'No cases match those filters now, so there is no file to make.');
  const params = caseListParams(filters);
  params.set('format', format);
  return outcome(true, `The ${format.toUpperCase()} file of ${casesCount(ids.length)} is ready. Press the download link.`, {
    action: 'cases_export_ready',
    download: { href: `${EXPORT_CASES_PATH}?${params}`, label: `Download the ${format.toUpperCase()} file` },
  });
}

// =============================================================================
// Someone else's address
// =============================================================================

const QUOTE_MARKS = "'‘’“”";

/** A typed word without the quotes around it and the sentence's own stop after it. Walked from each end: a pattern
 * anchored at the end re-reads a long run of "!" from every one of them. */
function bareWord(word: string): string {
  let from = 0;
  let to = word.length;
  while (from < to && QUOTE_MARKS.includes(word[from]!)) from++;
  while (to > from && (QUOTE_MARKS + '.!?').includes(word[to - 1]!)) to--;
  return word.slice(from, to);
}

/** The email addresses in the person's own words, as the pages store one. */
export function typedAddresses(said: string): Set<string> {
  const out = new Set<string>();
  for (const word of said.split(/[\s<>()[\]{},;:"|]+/)) {
    if (!word.includes('@')) continue;
    const email = normaliseRecipientEmail(bareWord(word));
    if (email) out.add(email);
  }
  return out;
}

/** The one address a card is for, when the person typed it, or the answer that asks for it. */
function theirAddress(asked: string, said: string): string | Answer {
  const email = normaliseRecipientEmail(asked);
  if (email && typedAddresses(said).has(email)) return email;
  return say("The person has to type the email address in this chat themselves. Ask them for it, one person at a time, and don't suggest one.", { needsInfo: true });
}

const NOT_FROM_CHAT = {
  reminders: "I can't add or remove someone on a case's reminders yet. It's on the case's own page, under \"Reminders for someone else\".",
  client: "I can't send an invitation to a case yet. It's on the case's own page.",
} as const;

/** Whether the chat may write to someone else yet (convex/lib/chatInvites.ts). */
export async function invitesOpen(token: string): Promise<boolean> {
  return await fetchQuery(api.chatConfirmations.invitesOpen, {}, { token });
}

export async function prepareAddReminderRecipient(params: InviteInput, token: string, said: string): Promise<Prepared> {
  if (!(await invitesOpen(token))) return say(NOT_FROM_CHAT.reminders);
  const c = await theCase(params.caseId, token);
  if (isAnswer(c)) return c;
  const email = theirAddress(params.email, said);
  if (typeof email !== 'string') return email;
  return {
    kind: 'plan',
    toolName: 'addReminderRecipient',
    args: { caseId: c._id, email },
    description: `Send ${email} an invitation to get the deadline reminders for ${caseLabel(c)}`,
    changes: [
      `One email goes to ${email} now, asking them to confirm. It names you, the employer and the job title.`,
      `Nothing more goes to them unless they confirm within ${INVITE_DAYS} days. Then they get this case's deadline reminders: the employer, the job title and the deadlines.`,
      ...(c.caseStatus === 'closed' ? ['This case is closed, so it has no reminders to send.'] : []),
      `To undo it, ask me to remove them, or remove them on the case's page. The invitation can't be called back once it's sent, and one address can be invited ${REMINDER_INVITES_PER_ADDRESS} times at most.`,
    ],
    // Always a card, whatever the action mode (tool-permissions.ts), drawn as an ordinary one: nothing is removed.
    permissionType: 'confirm',
    caseId: c._id,
    caseUpdatedAt: c.updatedAt,
  };
}

export async function prepareRemoveReminderRecipient(params: RemoveReminderRecipientInput, token: string): Promise<Prepared> {
  if (!(await invitesOpen(token))) return say(NOT_FROM_CHAT.reminders);
  const c = await theCase(params.caseId, token);
  if (isAnswer(c)) return c;
  const row = await fetchQuery(api.reminderRecipients.forCase, { caseId: c._id }, { token });
  if (!row) return say("No one else is on this case's reminders.");
  return {
    kind: 'plan',
    toolName: 'removeReminderRecipient',
    args: { caseId: c._id },
    description: `Take the second person off the reminders for ${caseLabel(c)}`,
    changes: [
      "This case's reminders stop going to them, and their address is deleted from the case. Your own reminders stay on.",
      "They aren't told, and no email is sent.",
      `To undo it, invite them again with their address. That sends a new invitation, and one address can be invited ${REMINDER_INVITES_PER_ADDRESS} times at most.`,
    ],
    caseId: c._id,
  };
}

export async function prepareInviteClient(params: InviteInput, token: string, said: string): Promise<Prepared> {
  if (!(await invitesOpen(token))) return say(NOT_FROM_CHAT.client);
  const c = await theCase(params.caseId, token);
  if (isAnswer(c)) return c;
  const email = theirAddress(params.email, said);
  if (typeof email !== 'string') return email;
  return {
    kind: 'plan',
    toolName: 'inviteClient',
    args: { caseId: c._id, email },
    description: `Invite ${email} to see ${caseLabel(c)}`,
    changes: [
      `One email goes to ${email} now, with a link that works for ${CLIENT_INVITE_DAYS} days. It names you and the case.`,
      'If they accept, they can read this case in their own account: its stage, its dates and its case and receipt numbers. They never see your notes or documents, and they can change nothing.',
      "To undo it, end the link on the case's page: the case leaves their account at once. The email can't be called back once it's sent.",
    ],
    permissionType: 'confirm',
    caseId: c._id,
    caseUpdatedAt: c.updatedAt,
  };
}

/**
 * Ask a page's own function to write to someone. A refusal it throws is passed up as it is; a call that failed any other
 * way may have sent the email, so nobody is told that nothing happened.
 */
export async function send<T>(call: () => Promise<T>): Promise<T | ActionOutcome> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof ConvexError) throw error;
    captureError(error, { operation: 'ai.reachActions.send' });
    return outcome(false, "We couldn't tell whether the invitation went out. Look on the case's page before you send it again.");
  }
}

export async function runAddReminderRecipient(args: Args, token: string): Promise<ActionOutcome> {
  if (!(await invitesOpen(token))) return outcome(false, NOT_FROM_CHAT.reminders);
  const caseId = args.caseId as Id<'cases'>;
  const email = String(args.email);
  const r = await send(() => fetchMutation(api.reminderRecipients.invite, { caseId, email }, { token }));
  if ('summary' in r) return r;
  if (!r.ok) return outcome(false, r.message, { caseId });
  return outcome(true, `The invitation is on its way to ${email}. Reminders start once they confirm.`, { caseId, action: 'reminder_recipient_invited' });
}

export async function runRemoveReminderRecipient(args: Args, token: string): Promise<ActionOutcome> {
  if (!(await invitesOpen(token))) return outcome(false, NOT_FROM_CHAT.reminders);
  const caseId = args.caseId as Id<'cases'>;
  const { removed } = await fetchMutation(api.reminderRecipients.remove, { caseId }, { token });
  return outcome(true, removed ? "Removed. Nothing more about this case goes to them." : "No one else was on this case's reminders.", { caseId, action: 'reminder_recipient_removed' });
}

export async function runInviteClient(args: Args, token: string): Promise<ActionOutcome> {
  if (!(await invitesOpen(token))) return outcome(false, NOT_FROM_CHAT.client);
  const caseId = args.caseId as Id<'cases'>;
  const email = String(args.email);
  const r = await send(() => fetchAction(api.clientCaseLinks.invite, { caseId, email }, { token }));
  if ('summary' in r) return r;
  if (!r.ok) return outcome(false, r.message, { caseId });
  if (!r.sent) return outcome(false, `The invitation for ${email} was saved, but its email couldn't be sent. Send it again from the case's page.`, { caseId });
  return outcome(true, `The invitation went to ${email}. The case's page shows when they accept.`, { caseId, action: 'client_invited' });
}
