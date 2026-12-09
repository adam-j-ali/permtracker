/**
 * The extension's side of the person's USCIS account page (registered with uscis-main.ts, only once they turn reading
 * on): it tells the service worker the person opened their account, and passes on what the page's own world kept of
 * an answer (receipts, forms, statuses, codes, dates and timestamps; never the person's details). A message that isn't
 * from this page, or that's too large to be an account's cases, is dropped.
 */
const TAG = "pt-uscis-capture";
const MAX_SIZE = 150_000;

chrome.runtime.sendMessage({ type: "pt-uscis-visit" }).catch(() => undefined);

window.addEventListener("message", (e: MessageEvent) => {
  if (e.source !== window || e.origin !== location.origin) return;
  const d = e.data as Record<string, unknown> | null;
  if (!d || d[TAG] !== true || typeof d.url !== "string" || d.url.length > 2_000) return;
  let size = 0;
  try {
    size = JSON.stringify(d.body ?? null).length;
  } catch {
    return;
  }
  if (d.body === undefined || d.body === null || size > MAX_SIZE) return;
  chrome.runtime.sendMessage({ type: "pt-uscis-capture", url: d.url, body: d.body }).catch(() => undefined);
});
