/**
 * Browser exceptions that are not ours, recognised by where they were thrown.
 * Used by PostHog's before_send in src/instrumentation-client.ts, and Sentry's
 * beforeSend in src/components/layout/SentryClientInit.tsx.
 *
 * Plain module, pure functions.
 */

type ExceptionList = Array<{ stacktrace?: { frames?: Array<{ function?: string; filename?: string }> } }>;

/**
 * True when an exception came from registering the service worker: the
 * browser's own register(), or Serwist's (minified `s.register`) reading a
 * registration the browser never handed back. That second shape was one
 * Chrome 151 client on Linux, nine times in a minute on Oct 7 2026, and it
 * tripped the new-error-type alert; no page breaks when it happens.
 */
export function fromServiceWorkerRegister(props: Record<string, unknown> | undefined, msg = ""): boolean {
  const list = props?.$exception_list as ExceptionList | undefined;
  const readsRegistration = /reading '(waiting|installing|active)'|evaluating '[^']*\.(waiting|installing|active)'/.test(msg);
  return (list || []).some((e) =>
    (e.stacktrace?.frames || []).some((f) => {
      const fn = f.function || "";
      return /ServiceWorkerContainer\.register|_registerScript/.test(fn) || (readsRegistration && /\.register$/.test(fn));
    }),
  );
}

/**
 * True when an exception names a bridge another app puts into its own
 * in-app browser: a crypto wallet's `window.ethereum`, or the native
 * `window.webkit.messageHandlers` an iPhone app's web view talks through.
 * This site uses neither. Seen Oct 9 2026: the wallet error on 3 iPhone visits
 * overnight (it tripped the new-error-type alert at 3:27 AM EDT), the web-view
 * one once. "Java object is gone" is an Android app's web view (Facebook's, on
 * two visits from Facebook links in October 2026) calling a bridge its app took away.
 */
export function fromInjectedBridge(msg = ""): boolean {
  // An app's script can reach the bridge through `top` or `self` as well as
  // `window` (Oct 17 2026: "top.webkit.messageHandlers.foregroundToBackground",
  // 10 events from one visit).
  return /\b(?:window|top|self|parent)\.ethereum\b|\b(?:window|top|self|parent)\.webkit\.messageHandlers\b|\bJava object is gone\b/.test(
    msg,
  );
}

/**
 * True when every file named is one of this site's page documents, never a
 * script: `https://permtracker.app/<page>`, or Sentry's `app:///<page>`. The
 * site's own code runs from script files under /_next/ (and sw.js); its few
 * inline scripts don't throw.
 */
export function onlyPageDocuments(files: string[]): boolean {
  if (files.length === 0) return false;
  return files.every((file) => {
    if (!/^(?:https?:\/\/[^/]+|app:\/\/)\//.test(file)) return false;
    const path = file.replace(/^(?:https?:\/\/[^/]+|app:\/\/)/, "").replace(/[?#].*$/, "");
    return !path.startsWith("/_next/") && !/\.m?js$/.test(path);
  });
}

/** Chrome (`CriOS/`) and the Google app (`GSA/`) on an iPhone: both put the same Translate and form scripts into a page. */
const GOOGLE_ON_IPHONE = /\b(?:CriOS|GSA)\//;

/**
 * True when Chrome for iPhone threw inside a script it put into the page itself
 * (its Translate and form helpers). Chrome files such a script's frames under
 * the page's own address, never a script file, and the line and column it gives
 * point at the page's markup, not at any script: past the page's end (4 visits
 * in the month to Oct 16 2026, lines 192 to 495 of a 130-line page), or inside
 * it on plain HTML (Sentry 5E, Oct 25 2026: "Maximum call stack size exceeded."
 * on /signup, every frame on an employer page, lines 193 to 229 of 296, all in
 * attribute text). The Google app does the same (Sentry 72 and 73, Dec 19 2026:
 * the overflow on /reset-password at line 236 of a 134-line page).
 */
export function fromInjectedPageScript(props: Record<string, unknown> | undefined, userAgent = ""): boolean {
  if (!GOOGLE_ON_IPHONE.test(userAgent)) return false;
  const frames = ((props?.$exception_list as ExceptionList | undefined) || []).flatMap((e) => e.stacktrace?.frames || []);
  return onlyPageDocuments(frames.map((f) => f.filename || ""));
}

/** The same rule for a Sentry event (`exception.values[].stacktrace.frames`). */
export function sentryEventFromInjectedPageScript(
  event: { exception?: { values?: ExceptionList } } | undefined,
  userAgent = "",
): boolean {
  if (!GOOGLE_ON_IPHONE.test(userAgent)) return false;
  const frames = (event?.exception?.values || []).flatMap((e) => e.stacktrace?.frames || []);
  return onlyPageDocuments(frames.map((f) => f.filename || ""));
}

/**
 * True when Chrome for iPhone reports "Maximum call stack size exceeded" with no frame at all. Its Translate script
 * overflows on a translated page and, from Chrome 150, files the error with an empty stack, so fromInjectedPageScript
 * (which places it by its frames) can't see it: Dec 6 2026, one reader in Traditional Chinese, 42 errors on 50 page
 * loads in eight hours, each within a second of the load, every page still working. An overflow in this site's own
 * code always carries frames in its script files, so it still reports, as does any other frameless error.
 */
export function framelessStackOverflowOnChromeIos(
  props: Record<string, unknown> | undefined,
  msg = "",
  userAgent = "",
): boolean {
  if (!GOOGLE_ON_IPHONE.test(userAgent) || !/^\s*Maximum call stack size exceeded\.?\s*$/.test(msg)) return false;
  const list = props?.$exception_list as ExceptionList | undefined;
  if (!list || list.length === 0) return false;
  return list.every((e) => (e.stacktrace?.frames || []).length === 0);
}

/** The same rule for a Sentry event (its first exception's message, `exception.values[].stacktrace.frames`). */
export function sentryEventFramelessStackOverflowOnChromeIos(
  event: { exception?: { values?: Array<{ value?: string; stacktrace?: { frames?: unknown[] } }> } } | undefined,
  userAgent = "",
): boolean {
  const values = event?.exception?.values || [];
  if (values.length === 0) return false;
  return framelessStackOverflowOnChromeIos(
    { $exception_list: values.map((v) => ({ stacktrace: { frames: (v.stacktrace?.frames || []) as Array<{ filename?: string }> } })) },
    values[0]?.value || "",
    userAgent,
  );
}

/** A browser extension's own script: Chrome's, Firefox's and Safari's (packaged as an app on a Mac). */
const EXTENSION_FILE = /^(?:chrome|moz|safari|safari-web)-extension:\/\/|^file:\/\/.*\.(?:safariextension|appex)\//;

/**
 * True when every frame of an exception is in a browser extension's own file,
 * so nothing of this site's code ran: PayPal Honey's Safari extension threw
 * "UnavailableError" from its own script on two pages on Oct 18 2026, and it
 * tripped the new-error-type alert. An error with even one frame of ours still reports.
 */
export function fromBrowserExtension(props: Record<string, unknown> | undefined): boolean {
  const frames = ((props?.$exception_list as ExceptionList | undefined) || []).flatMap((e) => e.stacktrace?.frames || []);
  return frames.length > 0 && frames.every((f) => EXTENSION_FILE.test(f.filename || ""));
}

/**
 * True when an error's own words name an extension's API or one extension's
 * known variables, for the errors Mobile Safari reports with no stack at all,
 * which `fromBrowserExtension` can't place. The extension messaging API
 * (`runtime.sendMessage`, `runtime.sendNativeMessage`, `runtime.connect`, `chrome.runtime`, `browser.runtime`:
 * 8 visits in the month to Oct 18 2026, "Invalid call to runtime.sendMessage().
 * Tab not found.") is one this site never calls, which exceptionNoise.test.ts
 * holds. `self.smartRules` and `self.curSiteRule` are an iPhone extension's own
 * (2 visits from Oct 14; one tripped the new-error-type alert at 1:27 AM EDT
 * Oct 19); neither name is in this site's source or build. `DarkReader` is the
 * Dark Reader extension's own global ("Can't find variable: DarkReader", an
 * iPhone, Oct 2026), which this site never names either.
 */
export function fromExtensionMessage(msg = ""): boolean {
  return /\b(?:runtime\.(?:send(?:Native)?Message|connect)|(?:chrome|browser)\.runtime)\b|\bself\.(?:smartRules|curSiteRule)\b|\bvariable: DarkReader\b|\bDarkReader is not defined\b/.test(
    msg,
  );
}

type ServerEvent = {
  request?: { method?: string; url?: string };
  exception?: { values?: Array<{ type?: string; value?: string }> };
};

/** What Next throws when a stranger POSTs to a page: a malformed form body, or RSC headers on a prerendered page. */
const STRAY_POST_ERROR = /Failed to parse body as FormData|header name does not match the field-name token|Expected RSC response, got /;

/** Paths that take POSTs on purpose: an error there is ours to see. */
const POST_ROUTES = /^\/(?:api|v1|mcp|ingest)(?:\/|$)/;

/**
 * True for a server error that a stranger's POST to a page set off. This site has no Server Actions, so none of its own
 * pages ever posts to a page; scanners and broken clients do. Next still reads such a body as a possible action and
 * throws on a malformed one ("Failed to parse body as FormData": an exploit probe of `/logupload`, Oct 26 2026, Sentry
 * 5F), and RSC headers on a POST to a prerendered page make it throw "Expected RSC response, got text/plain" (Sentry
 * 5B, 3 times since Oct 21). Neither touches anyone's page. An error from a POST to /api, /v1 or /mcp still reports.
 */
export function serverEventFromStrayPost(event: ServerEvent | undefined): boolean {
  if ((event?.request?.method || "").toUpperCase() !== "POST") return false;
  let path = "";
  try {
    path = new URL(event?.request?.url || "", "https://permtracker.app").pathname;
  } catch {
    return false;
  }
  if (POST_ROUTES.test(path)) return false;
  return (event?.exception?.values || []).some((v) => STRAY_POST_ERROR.test(v.value || ""));
}
