/**
 * What a click may tell PostHog about the page it came from (owner's call, Oct 12 2026).
 *
 * PostHog's autocapture sends the text and attributes of the clicked element and its
 * parents: `$el_text`, the `$elements_chain` string, sometimes `$elements`, and
 * `$selected_content` for copied text. In the signed-in app that text can be a client's
 * name, so there it's dropped entirely; on public pages it's DOL's public record and
 * stays, with identifiers that tie a visitor to one filing taken out first (a link to a
 * case lookup carried the case number in its href, which the address redaction never saw).
 *
 * Done in before_send (src/instrumentation-client.ts), the one place that sees every
 * event, rather than by flipping posthog-js's mask_all_text at runtime: the SDK copies
 * that switch into its click recorder through an internal refresh this code can't see.
 */
import { INVITE_KEY_SOURCE } from "../../convex/lib/inviteKeys";
import { mapStrings } from "./mapStrings";

/**
 * The signed-in app's first path segments: the folders of src/app/(authenticated).
 * analyticsRedact.test.ts holds this list to that folder.
 */
export const APP_SEGMENTS: ReadonlySet<string> = new Set([
  "admin",
  "calendar",
  "cases",
  "dashboard",
  "notifications",
  "settings",
  "timeline",
]);

/**
 * The shapes of one filing's number, matched wherever they sit: a clicked row's text runs its cells together
 * ("CaseG-100-24123-456789Certified"), so a rule that waits for a word's edge lets the number through.
 */
const NUMBERS: readonly RegExp[] = [
  // FLAG case numbers for every program: G-100-, P-100-, I-200-, H-300-, C-500-, JO-A-300- ...
  /(?:JO-)?[A-Z]-\d{3}-\d{5}-\d{6}/gi,
  // Old-form PERM numbers.
  /A-\d{5}-\d{5}/gi,
  // USCIS receipt numbers (the USCIS lookup keeps saved ones on screen).
  /[A-Z]{3}\d{10}/gi,
];

/** Shapes that identify one filing or one person. */
const IDENTIFIERS: readonly RegExp[] = [
  ...NUMBERS,
  // Email addresses. Every run is bounded (64 before the @, 63 a label, as the mail
  // standards have it), so the work stays in step with the text's length: unbounded,
  // one 200,000-character run of letters took a minute to rule out.
  // eslint-disable-next-line security/detect-unsafe-regex -- every run is bounded and each label starts at a required '.' its class leaves out, so the match is linear
  /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63})+/g,
];

const REDACTED = "[redacted]";

/**
 * The key in a recruitment record's share link (convex/lib/shareToken.ts), in a path or, encoded, inside another
 * parameter. The path before it stays, so a pasted link still reads as one.
 */
const SHARE_KEY = /((?:\/|%2F)share(?:\/|%2F)recruitment(?:\/|%2F))[A-Za-z0-9_-]+/gi;

/**
 * The key in an emailed invitation (convex/lib/inviteKeys.ts), after the `#` of its page and carried in sign-in's
 * `next` (encoded or not) or its `#`. The prefix stays, so a scrubbed address still says an invitation was there.
 */
// eslint-disable-next-line security/detect-non-literal-regexp -- the source is a constant in convex/lib/inviteKeys.ts, never a visitor's text
const INVITE_KEY = new RegExp(INVITE_KEY_SOURCE, "g");

/** A one-time code in the button of its email (convex/lib/codeLink.ts). The page takes it out of the address first thing
 * (src/lib/auth/emailedCode.ts), so this is for a browser where that didn't run. */
const EMAILED_CODE = /((?:#|%23)(?:code|reset-code|email-code)(?:=|%3D))[A-Za-z0-9]{6,}/gi;

/**
 * A string with every share link's key, invitation's key and emailed code replaced by "redacted", the path before
 * it kept. PostHog's scrub below and the one for error reports (redactNumbers) both use it.
 */
export function redactShareKey(s: string): string {
  return s.replace(SHARE_KEY, "$1redacted").replace(INVITE_KEY, "$1redacted").replace(EMAILED_CODE, "$1redacted");
}

/**
 * Whether a page address carries an invitation's key anywhere: PostHog never starts on such a page load
 * (src/instrumentation-client.ts), since its flags request sends the address and passes no before_send.
 */
export function carriesInviteKey(address: string): boolean {
  return address.search(INVITE_KEY) !== -1;
}

/** Whether a page address still carries an emailed one-time code: PostHog never starts there, for the same reason. */
export function carriesEmailedCode(address: string): boolean {
  return address.search(EMAILED_CODE) !== -1;
}

/** A string with every identifier replaced. */
export function redactIdentifiers(s: string): string {
  let out = redactShareKey(s);
  for (const re of IDENTIFIERS) out = out.replace(re, REDACTED);
  return out;
}

/**
 * Pages whose address is itself a key: a recruitment record shared by link (src/app/share), and an app's request to
 * sign in (/connect-app, which carries the app's one-time values). Nothing from them goes to PostHog, not even a page
 * view: the address would carry the key, and the page shows a client's applicants or an account's address.
 * instrumentation-client.ts never starts PostHog on one (its flags request carries the address and passes no
 * before_send), and before_send drops any event that names one anyway.
 */
const PRIVATE_PAGE = /^\/(?:share|connect-app)(?:\/|$)/i;

/** Whether a page's path is one of those pages. */
export function isPrivatePath(path: string): boolean {
  return PRIVATE_PAGE.test(path);
}

/** Whether an event came from one of those pages, by any field that names the page. */
export function isPrivatePageEvent(event: { properties?: Record<string, unknown> } | null | undefined): boolean {
  const props = event?.properties;
  if (!props) return false;
  return isPrivatePath(pathOf(props)) || (typeof props.url === "string" && isPrivatePath(pathOf({ $current_url: props.url })));
}

/**
 * Whether an event is a missed search from a browser tied to an account. The Privacy Policy says those words are "never
 * tied to an account", and a signed-in browser's events all are, so before_send drops it. The SDK marks every event
 * with `$is_identified`: anything but a plain false counts as tied.
 */
export function isLinkedSearchMiss(event: { event?: string; properties?: Record<string, unknown> } | null | undefined): boolean {
  return event?.event === "search_miss" && event.properties?.$is_identified !== false;
}

/** All a detached missed search carries: the words and their kind, and what PostHog needs to take the event. An
 * allowlist, so an id a newer SDK adds can't tie the words to anyone. */
const SEARCH_MISS_KEPT = ["token", "kind", "query", "$lib", "$host", "$insert_id", "$time"] as const;

/**
 * A missed search from a browser that keeps a cookie, cut loose from it: a later sign-in would otherwise join the words
 * to the account, and the Privacy Policy says they're never tied to one. Cookie-free events carry no such id.
 */
export function detachSearchMiss(
  event:
    | { event?: string; properties?: Record<string, unknown>; $set?: unknown; $set_once?: unknown }
    | null
    | undefined,
  id: () => string = () => `search-miss-${Math.random().toString(36).slice(2)}`,
): void {
  const props = event?.properties;
  if (event?.event !== "search_miss" || !props || props.distinct_id === "$posthog_cookieless") return;
  event.properties = {
    ...Object.fromEntries(SEARCH_MISS_KEPT.filter((key) => key in props).map((key) => [key, props[key]])),
    distinct_id: id(),
    $process_person_profile: false,
  };
  delete event.$set;
  delete event.$set_once;
}

/**
 * Parameters whose whole value is private whatever its shape: a looked-up case (`case`),
 * a USCIS receipt (`receipt`), a number carried to the person's road (`road`, src/lib/carriedCase.ts) and the
 * sealed review-link token (`t`, which opens to the reader's address on our server), and any password box or the code
 * Settings asks for. A plain `code` stays: it's a page's own word (a USCIS account code). The name must start at a `?`
 * or `&`, or start a query reported on its own without its question mark, so `showcase=` and `format=` are left alone;
 * inside an encoded return address (sign-in's `next`) the same names start at `%3F` or `%26`, and the value ends at the
 * next `%26`. In a sentence or a clicked element's markup the value also ends at a space or a quote.
 */
const PRIVATE_PARAMS = /((?:^|[?&]|%3F|%26)(?:case|receipt|road|t|[a-z]*password|emailcode)(?:=|%3D))(?:(?!%26)[^&#\s"'<>])*/gi;

/**
 * A string with every share key, private parameter, and case or receipt number replaced, for an error report: a
 * page's address can hold one. Email addresses are left to the caller's own rule (Sentry's labels them), and an envelope's own delivery address looks like one.
 */
export function redactNumbers(s: string): string {
  let out = redactShareKey(s).replace(PRIVATE_PARAMS, "$1redacted");
  for (const re of NUMBERS) out = out.replace(re, REDACTED);
  return out;
}

/** An email address as an address bar prints it, bounded like the plain one above. */
// eslint-disable-next-line security/detect-unsafe-regex -- every run is bounded and each label starts at a required '.' its class leaves out, so the match is linear
const ENCODED_EMAIL = /[\w.+-]{1,64}%40[\w-]{1,63}(?:\.[\w-]{1,63})+/gi;

/**
 * One page address, or any text that may hold one, with its private parameters, encoded email addresses and
 * identifiers taken out; the path stays, so the page is still measurable. String surgery rather than `new URL()`: an
 * address is sometimes a bare path ("/perm-case-status?case=X"), which `new URL()` throws on.
 */
export function redactAddress(v: string): string {
  let address = v.replace(PRIVATE_PARAMS, "$1redacted");
  if (address.includes("%40")) address = address.replace(ENCODED_EMAIL, REDACTED);
  return redactIdentifiers(address);
}

/** PostHog's own keys and account ids: random letters and digits that could look like a receipt number by chance. */
const IDS: ReadonlySet<string> = new Set(["token", "distinct_id", "$user_id", "$anon_distinct_id", "$device_id"]);

/**
 * Take what identifies a filing or a person out of everything one event says, in place: every string at any depth, in
 * its own fields and in the person properties it sets. A list of the fields that hold an address misses the next one:
 * a session's first address and the copy of the address inside each page-speed reading both went out that way.
 */
export function redactEvent(
  event: { properties?: unknown; $set?: unknown; $set_once?: unknown } | null | undefined,
): void {
  if (!event) return;
  for (const bag of [event.properties, event.$set, event.$set_once]) mapStrings(bag, redactAddress, IDS);
}

/** The page's path, from the event's own fields. */
function pathOf(props: Record<string, unknown>): string {
  if (typeof props.$pathname === "string") return props.$pathname;
  const url = typeof props.$current_url === "string" ? props.$current_url : "";
  const m = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*([^?#]*)/i.exec(url);
  return m ? m[1] || "/" : url.split(/[?#]/)[0] || "/";
}

/** Whether a path is a page of the signed-in app. */
export function isAppPath(path: string): boolean {
  const first = path.split("/").filter(Boolean)[0] ?? "";
  return APP_SEGMENTS.has(first.toLowerCase());
}

/** `text="..."` and `attr__x="..."` pairs in an elements chain; values escape `"` as `\"`. */
const TEXT_AND_ATTRIBUTES = /(?:text|attr__[\w-]+)="(?:\\.|[^"\\])*"/g;

/** The mark on a part that shows a person's own details (`data-private`), as an elements chain prints it. */
const PRIVATE_PART = /attr__data-private=/;

/** Whether the click landed inside a part marked as a person's own details. */
function onPrivatePart(props: Record<string, unknown>): boolean {
  if (typeof props.$elements_chain === "string" && PRIVATE_PART.test(props.$elements_chain)) return true;
  return Array.isArray(props.$elements) && props.$elements.some((el) => el && typeof el === "object" && "attr__data-private" in el);
}

/**
 * Scrub one event's click fields in place. App pages, and parts of any page marked
 * `data-private`, lose all element text and attributes (the tag, classes, position and
 * link stay, so a click still says which control it was); every page loses identifiers. Never throws (a throw in before_send
 * would drop the event); if scrubbing fails, the click fields go and the event stays.
 */
export function scrubClickEvent(props: Record<string, unknown> | undefined): void {
  if (!props) return;
  const hasClick =
    "$el_text" in props || "$elements_chain" in props || "$elements" in props || "$selected_content" in props;
  if (!hasClick) return;
  try {
    const wordless = isAppPath(pathOf(props)) || onPrivatePart(props);
    if (wordless) {
      delete props.$el_text;
      delete props.$selected_content;
      if (typeof props.$elements_chain === "string") {
        props.$elements_chain = props.$elements_chain.replace(TEXT_AND_ATTRIBUTES, "");
      }
    }
    for (const key of ["$el_text", "$elements_chain", "$selected_content"] as const) {
      const v = props[key];
      if (typeof v === "string") props[key] = redactIdentifiers(v);
    }
    if (Array.isArray(props.$elements)) {
      for (const el of props.$elements as Array<Record<string, unknown>>) {
        if (!el || typeof el !== "object") continue;
        for (const k of Object.keys(el)) {
          const isTextOrAttr = k === "$el_text" || k === "text" || (k.startsWith("attr__") && k !== "attr__href" && k !== "attr__class" && k !== "attr__id");
          if (wordless && isTextOrAttr) {
            delete el[k];
          } else if (typeof el[k] === "string") {
            el[k] = redactIdentifiers(el[k] as string);
          }
        }
      }
    }
  } catch {
    for (const key of ["$el_text", "$elements_chain", "$elements", "$selected_content"]) delete props[key];
  }
}

const FIELD_TAGS = new Set(["input", "select", "option", "textarea"]);
const BUTTON_INPUT = /attr__type="(?:submit|button|reset|image)"/;

/**
 * A click that only put the cursor in a field or opened a dropdown. The field's `change` event
 * records what was chosen, so the click adds nothing, and these were a fifth of every click PostHog
 * received (Nov 1 to 4 2026: 8,499 on text boxes and 5,624 on dropdowns of 70,442), with the
 * month's events projected past the free million. A submit or button input is a real press and
 * stays. Read before scrubClickEvent, which takes a signed-in page's attributes out.
 */
export function isFieldFocusClick(event: { event?: string; properties?: Record<string, unknown> } | null | undefined): boolean {
  const props = event?.properties;
  if (event?.event !== "$autocapture" || !props || props.$event_type !== "click") return false;
  const chain = typeof props.$elements_chain === "string" ? props.$elements_chain : "";
  const first = chain.split(";")[0] ?? "";
  const fromChain = first.split(/[.:]/)[0]?.toLowerCase() ?? "";
  const elements = Array.isArray(props.$elements) ? (props.$elements as Array<Record<string, unknown>>) : [];
  const tag = fromChain || String(elements[0]?.tag_name ?? "").toLowerCase();
  if (!FIELD_TAGS.has(tag)) return false;
  const type = String(elements[0]?.attr__type ?? "");
  return !(BUTTON_INPUT.test(first) || /^(submit|button|reset|image)$/i.test(type));
}
