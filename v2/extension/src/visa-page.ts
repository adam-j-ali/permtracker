/**
 * Runs on State's visa status page only once the person turned the reading on (visa/control.ts registers it): when a
 * result is on the page, hands what visa/page.ts reads to the service worker. The page swaps its result in without
 * loading again, so it's watched. It changes nothing on the page and asks State's site for nothing.
 */
import { VISA_READ_MESSAGE } from "./visa/flags";
import { readVisaPage } from "./visa/page";

let sent = "";
let waiting: ReturnType<typeof setTimeout> | null = null;

function look(): void {
  waiting = null;
  const read = readVisaPage(document, location.search);
  const now = JSON.stringify(read);
  if (!read || now === sent) return;
  sent = now;
  chrome.runtime.sendMessage({ type: VISA_READ_MESSAGE, read }).catch(() => undefined);
}

look();
new MutationObserver(() => {
  waiting ??= setTimeout(look, 300);
}).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
