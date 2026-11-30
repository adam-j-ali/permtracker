/**
 * One Turnstile check, without the Node runtime, for an HTTP route (the contact
 * form). The sign-up's check (convex/turnstile.ts) also issues a one-time pass;
 * this one only answers whether the token is good.
 *
 * Four answers, so a caller can tell a bot from an outage: "pass", "fail" (the
 * token is bad, used, expired, or for another form), "missing" (no token sent)
 * and "unreachable" (Cloudflare didn't answer, or no key is set). A token can be
 * checked once and is good for 300 seconds (Cloudflare's siteverify docs).
 */

const VERIFY_ENDPOINT = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Cloudflare's always-pass test secret, for local dev with no key set. */
const TEST_SECRET_ALWAYS_PASS = "1x0000000000000000000000000000000AA";

export type TurnstileResult = "pass" | "fail" | "missing" | "unreachable";

/**
 * The action the data routes' clearance widget runs under (src/components/security/ClearanceWidget.tsx), checked by
 * the /turnstile/clearance route so a token from the sign-up or contact form can't stand in for it. Cloudflare allows
 * up to 32 letters, digits, `_` and `-`.
 */
export const DATA_CLEARANCE_ACTION = "data-clearance";

/**
 * The secrets to ask with, in order: the current widget's, then TURNSTILE_SECRET_KEY_NEXT while the site moves to
 * another widget (Nov 30 2026: the site key and the secret came from two widgets after the repository move, and every
 * token was refused as the wrong secret for three weeks). With neither set outside production, Cloudflare's test key.
 */
export function turnstileSecrets(): string[] {
  const current = process.env.TURNSTILE_SECRET_KEY || (process.env.NODE_ENV === "production" ? "" : TEST_SECRET_ALWAYS_PASS);
  return [current, process.env.TURNSTILE_SECRET_KEY_NEXT || ""].filter(Boolean);
}

export interface SiteverifyAnswer {
  result: TurnstileResult;
  /** Cloudflare's reason codes on a refusal. */
  codes: string[];
  /** Every secret was refused as the wrong one: the site key and the secret aren't one widget's pair. */
  wrongSecret: boolean;
}

/** One token asked of Siteverify, trying the next secret only when Cloudflare calls the current one wrong. */
export async function siteverify(
  token: string,
  opts: { action?: string; remoteIp?: string; fetchImpl?: typeof fetch } = {},
): Promise<SiteverifyAnswer> {
  const secrets = turnstileSecrets();
  if (!secrets.length) return { result: "unreachable", codes: [], wrongSecret: false };
  let codes: string[] = [];
  for (const secret of secrets) {
    const body = new URLSearchParams({ secret, response: token });
    if (opts.remoteIp && opts.remoteIp !== "unknown") body.set("remoteip", opts.remoteIp);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5_000);
    try {
      const res = await (opts.fetchImpl ?? fetch)(VERIFY_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: controller.signal,
      });
      if (!res.ok) return { result: "unreachable", codes: [], wrongSecret: false };
      const data = (await res.json()) as { success?: boolean; action?: string; "error-codes"?: string[] };
      if (data.success) {
        if (opts.action && data.action && data.action !== opts.action) {
          console.warn(`[turnstile] a token made for ${data.action} came where ${opts.action} was expected`);
          return { result: "fail", codes: [], wrongSecret: false };
        }
        return { result: "pass", codes: [], wrongSecret: false };
      }
      codes = data["error-codes"] ?? [];
      if (!codes.includes("invalid-input-secret")) break;
    } catch {
      return { result: "unreachable", codes: [], wrongSecret: false };
    } finally {
      clearTimeout(timer);
    }
  }
  const wrongSecret = codes.includes("invalid-input-secret");
  // Cloudflare's reason, never the token: a refusal that says only "failed" can't be read (Nov 30 2026).
  console.warn(`[turnstile] Siteverify said no (${codes.join(", ") || "no code"}) for action ${opts.action ?? "-"}`);
  if (wrongSecret) console.error("[turnstile] every secret was refused as the wrong one: the site key and the secret aren't one widget's pair");
  // Cloudflare's own fault is an outage, not a bot.
  return { result: codes.includes("internal-error") ? "unreachable" : "fail", codes, wrongSecret };
}

export async function checkTurnstile(
  token: unknown,
  opts: { action?: string; remoteIp?: string; fetchImpl?: typeof fetch } = {},
): Promise<TurnstileResult> {
  if (typeof token !== "string" || token.trim().length === 0) return "missing";
  if (token.length > 2048) return "fail";
  return (await siteverify(token, opts)).result;
}
