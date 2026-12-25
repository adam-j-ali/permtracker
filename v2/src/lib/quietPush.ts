/**
 * Notifications that name nothing, for a phone other people can see: one choice a device keeps (Settings, Push
 * notifications), and the words shown in place of the real ones.
 *
 * The service worker applies it (src/app/sw.ts), because every push passes through there, the account's own and the
 * ones a page turned on with no account, so a new kind of push is covered the day it's added. The choice is the
 * device's and never reaches us. It lives in Cache Storage because a service worker can't read localStorage.
 */
export interface ShownPush {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

const STORE = "notification-choices";
const KEY = "/_choices/quiet-notifications";

/** Whether this device asked for notifications that name nothing. Throws when the browser can't say. */
export async function quietPushChosen(): Promise<boolean> {
  return (await caches.match(KEY, { cacheName: STORE })) !== undefined;
}

export async function chooseQuietPush(quiet: boolean): Promise<void> {
  const store = await caches.open(STORE);
  if (quiet) await store.put(KEY, new Response("on"));
  else await store.delete(KEY);
}

/** What kind of notice it is, and nothing about whose, which case or what changed. The tag and the page a tap opens stay. */
export function quietPush(push: ShownPush): ShownPush {
  const title = push.tag?.startsWith("deadline-")
    ? "You have a deadline reminder"
    : push.tag?.startsWith("auto-closure-")
      ? "One of your cases needs a look"
      : "You have an update";
  return { ...push, title, body: "Open it to see the details." };
}

/** The words to show here: the real ones, unless this device asked for quiet ones or its choice can't be read. */
export async function wordsForThisDevice(push: ShownPush): Promise<ShownPush> {
  const quiet = await quietPushChosen().catch(() => true);
  return quiet ? quietPush(push) : push;
}
