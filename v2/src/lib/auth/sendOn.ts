/**
 * When the sign-in page sends a browser that already holds a session on to its page.
 *
 * The browser keeps its own copy of a session, and that copy can outlive the server's cookie: the server ends the
 * session and clears the cookie, and the copy stays until its hour is up. The page asked for then sends the browser
 * back here, so sending it on again made a loop with no way to reach the form (Dec 25 2026: one phone, about twice a
 * second). A session is therefore sent on once. If this page opens again holding the same one, the server has refused
 * it, and the form stays.
 */

const KEY = "pt:sent-on";
/** A session's own token lasts an hour; after that the browser asks the server and drops its copy. */
const REMEMBERED_MS = 60 * 60_000;

function tabStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** True once for each session in this tab. False where the tab can't remember, since nothing could stop a loop there. */
export function maySendOn(session: string | null, store: Pick<Storage, "getItem" | "setItem"> | null = tabStore(), now = Date.now()): boolean {
  if (!session || !store) return false;
  try {
    const [sent, at] = (store.getItem(KEY) ?? "").split("|");
    if (sent === session && now - Number(at) < REMEMBERED_MS) return false;
    store.setItem(KEY, `${session}|${now}`);
    return true;
  } catch {
    return false;
  }
}

export const sendOn = (address: string): void => window.location.assign(address);
