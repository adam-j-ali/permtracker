/**
 * What to tell someone when a write to their case is refused for a reason the
 * server stated.
 *
 * A fixed "Failed to save, try again" for every refusal hides the two that
 * have a reason worth reading:
 *   - the per-user write limit (`caseCreate` / `caseUpdate` in
 *     convex/rateLimitConfig.ts), which the rate limiter throws as
 *     `ConvexError({ kind: "RateLimited", name, retryAfter })`, where a retry
 *     straight away fails again;
 *   - a plain-text `ConvexError` (the 50-document cap, a file over 20 MB), whose
 *     text already says what happened.
 * Anything else keeps the caller's fallback.
 */
import { ConvexError } from "convex/values";

/** Milliseconds until the rate limiter lets the write through, when that's the refusal. */
export function rateLimitRetryMs(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const data = (error as { data?: unknown }).data;
  if (data && typeof data === "object" && (data as { kind?: unknown }).kind === "RateLimited") {
    const retry = (data as { retryAfter?: unknown }).retryAfter;
    return typeof retry === "number" && retry > 0 ? retry : 0;
  }
  // A wrapped or re-thrown error can carry only the text; the JSON is in it.
  const message = (error as { message?: unknown }).message;
  if (typeof message !== "string") return null;
  const match = message.match(/\{[^{}]*"kind"\s*:\s*"RateLimited"[^{}]*\}/);
  if (!match) return null;
  try {
    const retry = (JSON.parse(match[0]) as { retryAfter?: unknown }).retryAfter;
    return typeof retry === "number" && retry > 0 ? retry : 0;
  } catch {
    return 0;
  }
}

export function caseWriteErrorMessage(error: unknown, fallback: string): string {
  const retryMs = rateLimitRetryMs(error);
  if (retryMs !== null) {
    const seconds = Math.max(1, Math.ceil(retryMs / 1000));
    return `Too many changes in a minute. Wait ${seconds} ${seconds === 1 ? "second" : "seconds"} and save again.`;
  }
  return plainError(error, fallback);
}

/** The case form's words for a date that reads better to a person waiting on their case. */
const PLAIN_WORDS: [RegExp, string][] = [
  [/\bETA 9089 certification\b/g, "PERM certification"],
  [/\bETA 9089 filing\b/g, "PERM filing"],
  [/\bETA 9089\b/g, "PERM"],
];

/** "Validation failed: [V-X-01] field: message; ..." as its messages, each once, in sentences; null for other text. */
function plainValidation(text: string): string | null {
  const body = /^\s*Validation failed:\s*([\s\S]*)$/.exec(text)?.[1];
  if (body === undefined) return null;
  const said = body
    .split(/;\s*(?=\[V-|[a-z0-9_]+:)/i)
    .map((part) => part.replace(/^\[V-[A-Z0-9-]+\]\s*/i, "").replace(/^[a-z0-9_]+:\s*/, "").trim())
    .filter(Boolean)
    .map((part) => {
      let out = part;
      for (const [from, to] of PLAIN_WORDS) out = out.replace(from, to);
      // "I-140 filing date must be after ..." reads as the person's own: "Your I-140 filing date ...".
      out = out.replace(/^((?:I-\d{3}|PERM|PWD|Work permit|Travel document|The)\b)/, (m) => (m === "The" ? m : `Your ${m}`));
      out = out.replace(/ after (PERM|I-\d{3}) /, " after your $1 ");
      return /[.!?]$/.test(out) ? out : `${out}.`;
    });
  return said.length > 0 ? [...new Set(said)].join(" ") : null;
}

/**
 * What a refused write says to the person, in plain words: the server's own reason when it gave one (a date rule, a
 * cap, a missing case), never a request ID, a rule code, a field name or a bare "Server Error". Anything else is the
 * caller's fallback; the detail stays in the logs and Sentry.
 */
export function plainError(error: unknown, fallback: string): string {
  const data = error instanceof ConvexError ? (error.data as unknown) : undefined;
  const fromData = typeof data === "string" ? data : data && typeof data === "object" && typeof (data as { message?: unknown }).message === "string" ? (data as { message: string }).message : null;
  // A ConvexError that crossed the wire as a plain Error keeps its text after "ConvexError: ", up to the stack.
  const fromMessage = error instanceof Error ? /ConvexError:\s*([^\n]+)/.exec(error.message)?.[1] ?? null : null;
  const text = (fromData ?? fromMessage)?.trim();
  if (!text) return fallback;
  return plainValidation(text) ?? text;
}
