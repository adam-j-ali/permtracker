/**
 * Whether the chat may send an invitation to someone else, or take a second person off a case's reminders. The address
 * someone types for it goes to the chat's AI providers and stays in the conversation, so it's closed until the Privacy
 * Policy says that: the switch is the Convex env var CHAT_INVITES_OPEN, and anything but "on" is off. The case's own
 * page does both, whatever this says.
 */
export function chatInvitesOpen(): boolean {
  return process.env.CHAT_INVITES_OPEN === "on";
}
