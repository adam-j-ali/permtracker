import { sideOf, type SideProfile } from "./audience";

/**
 * Whether an account has the assistant: the side that manages cases does, and the waiting side does while
 * WAITING_ASSISTANT_OPEN is "on" (`npx convex env set WAITING_ASSISTANT_OPEN on`, no release needed). Everything that
 * shows it or answers for it reads this one answer, `hasAssistant` on the account's own profile
 * (users.currentUserProfile): its button, the old chats card in Settings, /api/chat.
 */
export const assistantFor = (profile: SideProfile): boolean =>
  sideOf(profile) === "managing" || process.env.WAITING_ASSISTANT_OPEN === "on";
