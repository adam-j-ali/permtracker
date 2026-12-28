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

/** The shapes of one filing's number. */
const NUMBERS: readonly RegExp[] = [
  // Each shape starts at a word's edge or right after a %-escape (a number inside an encoded return address), and
  // ends where no letter or digit follows, so a carried receipt's "_I-140" doesn't shelter it.
  // FLAG case numbers for every program: G-100-, P-100-, I-200-, H-300-, C-500-, JO-A-300- ...
  /(?:(?<=%[0-9A-F]{2})|\b)(?:JO-)?[A-Z]-\d{3}-\d{5}-\d{6}(?![A-Z0-9])/gi,
  // Old-form PERM numbers.
  /(?:(?<=%[0-9A-F]{2})|\b)A-\d{5}-\d{5}(?![A-Z0-9])/gi,
  // USCIS receipt numbers (the USCIS lookup keeps saved ones on screen).
  /(?:(?<=%[0-9A-F]{2})|\b)[A-Z]{3}\d{10}(?![A-Z0-9])/gi,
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
 * The key in an invitation to see a case someone keeps for you (convex/lib/clientCaseLinks.ts): `pcl_` and 40 letters
 * and digits, after the `#` of /cases/shared/accept, and carried in sign-in's `next` (encoded or not) or its `#`. The
 * prefix stays, so a scrubbed address still says an invitation was there.
 */
const CLIENT_LINK_KEY = /pcl_[A-Za-z0-9]{40}/g;

/** A one-time code in the button of its email (convex/lib/codeLink.ts). The page takes it out of the address first thing
 * (src/lib/auth/emailedCode.ts), so this is for a browser where that didn't run. */
const EMAILED_CODE = /((?:#|%23)(?:code|reset-code|email-code)(?:=|%3D))[A-Za-z0-9]{6,}/gi;

/**
 * A string with every share link's key, client invitation's key and emailed code replaced by "redacted", the path before
 * it kept. PostHog's scrub below and the one for error reports (redactNumbers) both use it.
 */
export function redactShareKey(s: string): string {
  return s.replace(SHARE_KEY, "$1redacted").replace(CLIENT_LINK_KEY, "pcl_redacted").replace(EMAILED_CODE, "$1redacted");
}

/**
 * Whether a page address carries a client invitation's key anywhere: PostHog never starts on such a page load
 * (src/instrumentation-client.ts), since its flags request sends the address and passes no before_send.
 */
export function carriesClientLinkKey(address: string): boolean {
  return /pcl_[A-Za-z0-9]{40}/.test(address);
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
 * Pages whose address is itself a key: a recruitment record shared by link (src/app/share). Nothing from them goes
 * to PostHog, not even a page view: the address would carry the key, and the page shows a client's applicants.
 * instrumentation-client.ts never starts PostHog on one (its flags request carries the address and passes no
 * before_send), and before_send drops any event that names one anyway.
 */
const PRIVATE_PAGE = /^\/share(?:\/|$)/i;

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

/** The event fields that hold a page address. */
const ADDRESS_FIELDS = [
  "$current_url",
  "$referrer",
  "$pathname",
  "url",
  "$initial_current_url",
  "$initial_referrer",
  "$initial_pathname",
] as const;

/**
 * Parameters whose whole value is private whatever its shape: a looked-up case (`case`),
 * a USCIS receipt (`receipt`), a number carried to the person's road (`road`, src/lib/carriedCase.ts) and the
 * sealed review-link token (`t`, which opens to the reader's address on our server), and any password box or the code
 * Settings asks for. A plain `code` stays: it's a page's own word (a USCIS account code). The name must start at a `?`
 * or `&`, so `showcase=` and `format=` are left alone; inside an encoded return address (sign-in's `next`) the
 * same names start at `%3F` or `%26`, and the value ends at the next `%26`.
 */
const PRIVATE_PARAMS = /((?:[?&]|%3F|%26)(?:case|receipt|road|t|[a-z]*password|emailcode)(?:=|%3D))(?:(?!%26)[^&#])*/gi;

/** The same parameters inside a sentence, where the value also ends at a space or a quote, and at the start of a query
 * reported on its own, without its question mark. */
const PRIVATE_PARAMS_IN_TEXT = /((?:^|[?&]|%3F|%26)(?:case|receipt|road|t|[a-z]*password|emailcode)(?:=|%3D))(?:(?!%26)[^&#\s"'<>])*/gi;

/**
 * A string with every share key, private parameter, and case or receipt number replaced, for an error report: a
 * page's address can hold one. Email addresses are left to the caller's own rule (Sentry's labels them), and an envelope's own delivery address looks like one.
 */
export function redactNumbers(s: string): string {
  let out = redactShareKey(s).replace(PRIVATE_PARAMS_IN_TEXT, "$1redacted");
  for (const re of NUMBERS) out = out.replace(re, REDACTED);
  return out;
}

/** An email address as an address bar prints it, bounded like the plain one above. */
// eslint-disable-next-line security/detect-unsafe-regex -- every run is bounded and each label starts at a required '.' its class leaves out, so the match is linear
const ENCODED_EMAIL = /[\w.+-]{1,64}%40[\w-]{1,63}(?:\.[\w-]{1,63})+/gi;

/**
 * Take what identifies a filing or a person out of every page address in one bag of
 * event fields, in place: the private parameters by name, then any identifier by its
 * shape (a case number typed into the site search rides in `q=`).
 *
 * String surgery rather than `new URL()`: these fields are sometimes a bare path
 * ("/perm-case-status?case=X"), which `new URL()` throws on, and a throw inside
 * before_send would drop the event. The path stays, so the page is still measurable.
 */
export function redactAddresses(props: Record<string, unknown> | undefined): void {
  if (!props) return;
  for (const key of ADDRESS_FIELDS) {
    const v = props[key];
    if (typeof v !== "string") continue;
    props[key] = redactAddress(v);
  }
}

/** One page address with its private parameters, encoded email addresses and identifiers taken out; the path stays. */
export function redactAddress(v: string): string {
  let address = v.replace(PRIVATE_PARAMS, "$1redacted");
  if (address.includes("%40")) address = address.replace(ENCODED_EMAIL, REDACTED);
  return redactIdentifiers(address);
}

/** Attributes that point somewhere: scrubbed like a page address, so the link still says where it goes. */
const URL_ATTRIBUTES: ReadonlySet<string> = new Set(["href", "src", "action", "formaction", "poster", "xlink:href", "srcset"]);

/**
 * Attributes that label what's on screen in words (a case's employer, a client's name): masked whole, as the
 * recording masks every text node. The analytics hook (data-attr) and a part's state stay, so a replay still reads.
 */
const LABEL_ATTRIBUTE = /^(?:aria-(?:label|description|valuetext|placeholder|roledescription)|title|alt|placeholder|value|label|data-(?!attr$|state$|slot$|side$|orientation$)[\w-]+)$/i;

/**
 * Session replay's attribute mask (session_recording.maskAttributeFn, and the scrub of each recording event in
 * before_send): a link keeps its path without its private parameters or identifiers, a label is masked, and any
 * other attribute loses only the identifiers in it.
 */
export function maskReplayAttribute(name: string, value: string): string {
  if (!value) return value;
  const key = name.toLowerCase();
  if (URL_ATTRIBUTES.has(key)) return redactAddress(value);
  if (LABEL_ATTRIBUTE.test(key)) return "***";
  return redactIdentifiers(value);
}

/**
 * A session replay event (`$snapshot`) scrubbed in place before it leaves: every element attribute through
 * maskReplayAttribute, the page address a recording carries (`href`) through redactAddress, and identifiers out of
 * every other string. Walked with a stack, never recursion, since a page's element tree can run deep. Needs the
 * recorder's own compression off (compress_events: false), or the element tree arrives as one compressed string.
 */
export function scrubSnapshotEvent(event: { event?: string; properties?: Record<string, unknown> } | null | undefined): void {
  if (!event || event.event !== "$snapshot" || !event.properties) return;
  const stack: unknown[] = [event.properties.$snapshot_data];
  while (stack.length > 0) {
    const value = stack.pop();
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const item: unknown = value[i];
        if (typeof item === "string") value[i] = redactIdentifiers(item);
        else if (item && typeof item === "object") stack.push(item);
      }
      continue;
    }
    if (!value || typeof value !== "object") continue;
    const obj = value as Record<string, unknown>;
    for (const key of Object.keys(obj)) {
      const item = obj[key];
      if (typeof item === "string") {
        obj[key] = key === "href" ? redactAddress(item) : redactIdentifiers(item);
      } else if (key === "attributes" && item && typeof item === "object" && !Array.isArray(item)) {
        const attrs = item as Record<string, unknown>;
        for (const name of Object.keys(attrs)) {
          const v = attrs[name];
          if (typeof v === "string") attrs[name] = maskReplayAttribute(name, v);
          else if (v && typeof v === "object") stack.push(v);
        }
      } else if (item && typeof item === "object") {
        stack.push(item);
      }
    }
  }
}

type AddressBag = Record<string, unknown> | undefined;

/** `value` as a bag of fields, when it is one. */
function bag(value: unknown): AddressBag {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
}

/**
 * Every place one event carries a page address: its own fields, and the person
 * properties it sets. A signed-in person's first page (`$initial_current_url`) rides in
 * `$set_once` on every event, at the top of the event or inside its properties
 * depending on the event.
 */
export function redactEventAddresses(
  event: { properties?: AddressBag; $set?: AddressBag; $set_once?: AddressBag } | null | undefined,
): void {
  if (!event) return;
  redactAddresses(event.properties);
  redactAddresses(event.$set);
  redactAddresses(event.$set_once);
  redactAddresses(bag(event.properties?.$set));
  redactAddresses(bag(event.properties?.$set_once));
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
