/**
 * The extension's side of the person's USCIS account page (registered with uscis-main.ts, only once they turn reading
 * on): it tells the service worker the person opened their account, and passes on the reads the page's own world
 * made (receipts, forms, statuses, update codes and days; never the person's details). A message that isn't from this
 * page, or that's too large to be an account's cases, is dropped.
 */
const TAG = "pt-uscis-capture";
const MAX_SIZE = 200_000;

chrome.runtime.sendMessage({ type: "pt-uscis-visit" }).catch(() => undefined);

window.addEventListener("message", (e: MessageEvent) => {
  if (e.source !== window || e.origin !== location.origin) return;
  const d = e.data as Record<string, unknown> | null;
  if (!d || d[TAG] !== true || typeof d.url !== "string" || d.url.length > 2_000) return;
  let size = 0;
  try {
    size = JSON.stringify(d.reads).length;
  } catch {
    return;
  }
  if (!Array.isArray(d.reads) || size > MAX_SIZE) return;
  chrome.runtime.sendMessage({ type: "pt-uscis-capture", url: d.url, reads: d.reads }).catch(() => undefined);
});
