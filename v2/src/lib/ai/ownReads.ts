/**
 * What a person can open in the app besides their own cases, for the assistant: the cases another account shares with
 * them and what they follow by email. Each read is the one the app's own page makes, so the assistant sees what that
 * page shows and nothing else. They read, and change nothing.
 */
import 'server-only';

import { fetchQuery } from 'convex/nextjs';

import { api } from '@convex/_generated/api';
import { caseForAssistant } from '@convex/lib/caseForAssistant';
import { MAIL_KINDS, NOTIFICATION_SETTINGS_PATH, subscriptionRows, uscisCheckedNote, type SubscriptionRow } from '@convex/lib/mailKinds';
import { readNumberStatuses } from '@/lib/db/numberStatuses';
import { SITE_URL } from '@/lib/constants/site';
import { shownProgress } from '@/lib/perm';
import { softFail } from '@/lib/softRead';
import { easternDay } from '@/lib/time';

/** The most shared cases one answer reads in full; the list names the rest. */
const SHARED_READ_MAX = 10;

const dayOfInstant = (ms: number | null | undefined) => (ms == null ? null : easternDay(ms));

/** The cases shared with the signed-in account, each as /cases/shared/<id> reads it (clientCaseLinks.sharedCase). */
export async function readSharedCases(token: string): Promise<Record<string, unknown>> {
  const list = await fetchQuery(api.clientCaseLinks.sharedWithMe, {}, { token });
  if (list.length === 0) return { count: 0, note: 'No case is shared with this account.' };
  const today = easternDay();
  const read = await Promise.all(list.slice(0, SHARED_READ_MAX).map((i) => fetchQuery(api.clientCaseLinks.sharedCase, { linkId: i.linkId }, { token })));
  const cases = read.flatMap((shared) => {
    if (!shared) return [];
    const { progressStatus } = shownProgress(shared.case, today);
    return [
      {
        sharedBy: shared.sharedBy,
        ...(shared.firm ? { lawFirm: shared.firm.name } : {}),
        sharedOn: easternDay(new Date(shared.acceptedAt)),
        page: `${SITE_URL}/cases/shared/${shared.linkId}`,
        dolStatusAlert: shared.alerts.state,
        // The firm keeps these: every date in here is the firm's, never one the person entered.
        theFirmsCase: { ...caseForAssistant(shared.case), progressStatus },
      },
    ];
  });
  return {
    count: list.length,
    note: "A firm or another account keeps these cases and shares them with this person, who can read them and not change them. Call their dates the firm's.",
    cases,
    ...(list.length > cases.length ? { alsoShared: list.slice(SHARED_READ_MAX).map((i) => ({ title: i.title, sharedBy: i.sharedBy })) } : {}),
  };
}

/**
 * What the account follows by email, as Settings lists it (emailPrefs.mine: the account's proved address, confirmed
 * follows), with the newest status of a case or receipt and the day it changed.
 */
export async function readMyAlerts(token: string): Promise<Record<string, unknown>> {
  const page = `${SITE_URL}${NOTIFICATION_SETTINGS_PATH}`;
  const state = await fetchQuery(api.emailPrefs.mine, {}, { token });
  if (!state) return { page, note: "The account's email address isn't confirmed, so its follows can't be listed." };
  const rows = subscriptionRows(state);
  const numbers = rows.alerts.filter((r) => r.kind === 'case').map((r) => r.detail);
  const dol = numbers.length ? await readNumberStatuses(numbers, []).then((x) => x.dol, softFail('ai.myAlerts.statuses', null)) : {};

  const statusOf = (r: SubscriptionRow): Record<string, unknown> => {
    if (r.kind === 'uscis') {
      const a = state.uscisAlerts.find((x) => x.id === r.id);
      return a ? { newest: uscisCheckedNote(a), statusChangedOn: dayOfInstant(a.changedAt) } : {};
    }
    if (r.kind !== 'case') return {};
    const found = dol?.[r.detail];
    if (found) return { newest: found.status, statusChangedOn: found.since };
    return { newest: found === null ? 'DOL has no record of this number yet' : "The status couldn't be read just now" };
  };
  const follows = [...rows.alerts, ...rows.digests, ...rows.account].map((r) => ({
    what: MAIL_KINDS[r.kind].one,
    which: r.detail,
    ...statusOf(r),
  }));
  return {
    page,
    follows,
    note: follows.length === 0 ? "Nothing is followed on this account's address." : 'Never put a receipt number in a link.',
  };
}
