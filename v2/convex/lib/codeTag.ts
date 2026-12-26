/**
 * The mark on a sign-up's or a sign-in's code email, so the browser waiting for that code can hear that its address
 * refused it (convex/refusedCodes.ts). The page makes a random key, keeps it and sends it along; the email carries the
 * key's hash as a tag, and Resend repeats its tags in what it says about that email. The key alone asks about the code,
 * so nobody can ask about an address, and nothing says whether an address has an account.
 */
import { hashPass } from "./turnstilePass";

export const CODE_TAG = "auth_code";

/** A page's key for one code. */
export { newPass as newCodeKey } from "./turnstilePass";

/** The tag for a page's key, or null for anything that isn't one. */
export async function codeTagOf(key: unknown): Promise<string | null> {
  return typeof key === "string" && /^[0-9a-f]{64}$/.test(key) ? await hashPass(key) : null;
}

/** The email's tags: none for a code nobody's page is waiting to hear about. */
export function codeTags(ctx: { codeTag?: string } | undefined): { name: string; value: string }[] | undefined {
  return ctx?.codeTag ? [{ name: CODE_TAG, value: ctx.codeTag }] : undefined;
}
