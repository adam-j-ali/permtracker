/**
 * The rules for a firm's team that need no database (convex/team.ts holds the functions, ./caseAccount.ts whose cases a
 * signed-in person works on): the switch, the limits, the invitation's key and what its email says.
 *
 * @module
 */
import { hashInviteKey, isInviteKey, newInviteKey, TEAM_KEY_PREFIX } from "./inviteKeys";
import { inviterAtStart } from "./clientCaseLinks";
import { SITE_URL } from "./links";
import { TEXT_LEGAL_LINE } from "./textFooter";

/**
 * Whether an account can bring colleagues in. Closed until the Privacy Policy describes it: the Convex env var
 * TEAM_OPEN, "on" only. While it's closed nobody is invited, and a colleague already in sees only their own account.
 */
export function teamOpen(): boolean {
  return process.env.TEAM_OPEN === "on";
}

/** Colleagues one account holds at once, invited or joined. */
export const TEAM_MAX = 10;

/** The kind the invitation is sent as (./email.ts, sendOrQueue). */
export const TEAM_INVITE_KIND = "team-invite";

const KEY_PURPOSE = "team-accept";
export const newTeamKey = (randomBytes: (n: number) => Uint8Array): string => newInviteKey(TEAM_KEY_PREFIX, randomBytes);
export const isTeamKey = (text: string): boolean => isInviteKey(TEAM_KEY_PREFIX, text);
export const hashTeamKey = (key: string): Promise<string> => hashInviteKey(KEY_PURPOSE, key);

/** The signed-in page an invitation opens, its key after the `#` (./inviteKeys.ts). */
export const TEAM_ACCEPT_PATH = "/cases/team/accept";
export const teamAcceptUrl = (key: string): string => `${SITE_URL}${TEAM_ACCEPT_PATH}#${key}`;

/** What a colleague can do and never can: said by the invitation, its page and Settings, in the Privacy Policy's terms. */
export const COLLEAGUE_CAN = "see and change the cases in the account, except any the account holder marked as their own";
export const COLLEAGUE_CANT = "Deleting a case, sharing one with a client and the account's settings stay with the account holder.";

export function teamInviteSubject(inviter: string): string {
  return `${inviterAtStart(inviter)} invited you to work on their cases on PERM Tracker`;
}

/** The invitation as plain text, for mail apps that show no HTML. */
export function teamInviteText(inviter: string, link: string, worksUntil: string): string {
  return [
    `${inviterAtStart(inviter)} invited you to work on their cases on PERM Tracker, with your own sign-in.`,
    "",
    `Once you accept, you can ${COLLEAGUE_CAN}. ${COLLEAGUE_CANT}`,
    "",
    "They see your email address and which cases you add or change. They never see your own cases. Either of you can end it at any time.",
    "",
    "See the invitation (the page has an Accept and a Decline button):",
    link,
    "",
    `To accept, sign in to PERM Tracker with this email address, or make an account with it first. The link works until ${worksUntil}.`,
    "",
    "If you weren't expecting this, ignore it. Nothing more will be sent, and we'll delete your address when the invitation ends.",
    "",
    "PERM Tracker",
    SITE_URL,
    TEXT_LEGAL_LINE,
  ].join("\n");
}
