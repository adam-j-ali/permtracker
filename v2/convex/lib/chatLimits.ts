/**
 * What one conversation may hold and what one message may carry, shared by the
 * Convex functions that store the chat and by the app that sends it.
 *
 * Each limit is said where it bites: the composer counts characters toward
 * `userMessageChars`, the chat route refuses a turn in a full conversation with
 * a sentence that says so, and the history panel says when it lists only the
 * newest conversations. Retention (90 days, scheduledJobs) bounds the rest.
 */
export const CHAT_LIMITS = {
  /** Messages one conversation holds; past it the chat asks for a new one. */
  messagesPerConversation: 400,
  /** Characters a person may type in one message (the composer's own limit). */
  userMessageChars: 8_000,
  /** Characters kept of one assistant reply. */
  assistantMessageChars: 60_000,
  /** Characters kept of one tool call's arguments. */
  toolArgumentsChars: 20_000,
  /** Characters kept of one tool call's result. */
  toolResultChars: 40_000,
  /** Conversations the history panel lists, newest first. */
  conversationsListed: 200,
  /** The most it lists once the person asks for older ones (each is read whole, with its summary). */
  conversationsListedMost: 2_000,
} as const;

/**
 * Reads of one conversation's messages stop here: a little past the cap,
 * because a reply is saved after the check that let its question in.
 */
export const MESSAGE_READ_CAP = CHAT_LIMITS.messagesPerConversation + 100;

/** The words the chat shows when a conversation is full. */
export const CONVERSATION_FULL_MESSAGE =
  `This conversation has reached ${CHAT_LIMITS.messagesPerConversation} messages. ` +
  "Start a new one from the history button to keep going.";

/**
 * A tool result kept to `max` characters. The app parses every stored result as JSON (to find a navigation or a
 * form it should act on), so a JSON answer cut mid-string can't be read back: a long one is kept as JSON that says
 * it was cut, with as much of its start as fits. Any other text is cut as `clipText` cuts it.
 */
export function clipToolResult(text: string, max: number): string {
  if (text.length <= max) return text;
  try {
    JSON.parse(text);
  } catch {
    return clipText(text, max);
  }
  let keep = max - 200;
  for (;;) {
    const out = JSON.stringify({ cut: true, chars: text.length, note: `cut at ${max.toLocaleString("en-US")} characters`, start: text.slice(0, keep) });
    if (out.length <= max || keep <= 0) return out;
    keep = Math.max(0, Math.floor((keep * max) / out.length) - 50);
  }
}

/** Keep at most `max` characters, saying where the text was cut. */
export function clipText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n[cut at ${max.toLocaleString("en-US")} characters]`;
}
