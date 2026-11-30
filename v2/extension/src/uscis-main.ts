/**
 * Runs in the person's own USCIS account page (the page's own world, registered only once they turn reading on), and
 * reads the case data their page already asked for. It makes no request of its own and changes none: it watches the
 * answers to the page's GET requests on the account's site that come back as JSON, reads them with the paste reader's
 * one parser (`readsFrom`), which never reads under a key that holds a person or their details, and hands only those
 * reads (receipts, forms, statuses, update codes and days) to the extension's relay (uscis-relay.ts). The person's
 * name, A-Number, date of birth and address never leave the page. Nothing else on the page is read.
 */
import { capturable, readsFrom } from "./uscis/capture";

const ORIGIN = location.origin;
export const CAPTURE_TAG = "pt-uscis-capture";

function hand(path: string, json: unknown): void {
  const reads = readsFrom(json);
  if (reads.length > 0) window.postMessage({ [CAPTURE_TAG]: true, url: path, reads }, ORIGIN);
}

const pageFetch = window.fetch;
window.fetch = async function (this: unknown, ...args: Parameters<typeof fetch>): Promise<Response> {
  const res = await pageFetch.apply(this, args);
  try {
    const req = args[0] instanceof Request ? args[0] : null;
    const url = req ? req.url : String(args[0]);
    const method = args[1]?.method ?? req?.method ?? "GET";
    const path = capturable(url, ORIGIN, method, res.headers.get("content-type"));
    if (path && res.ok) {
      res
        .clone()
        .json()
        .then((j: unknown) => hand(path, j))
        .catch(() => undefined);
    }
  } catch {
    // Reading is a bystander: whatever goes wrong here, the page gets its answer untouched.
  }
  return res;
};

type Marked = XMLHttpRequest & { __ptRequest?: { method: string; url: string } };
const pageOpen = XMLHttpRequest.prototype.open;
const pageSend = XMLHttpRequest.prototype.send;
XMLHttpRequest.prototype.open = function (this: Marked, method: string, url: string | URL, ...rest: unknown[]) {
  this.__ptRequest = { method: String(method), url: String(url) };
  return (pageOpen as (...a: unknown[]) => void).call(this, method, url, ...rest);
} as typeof XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.send = function (this: Marked, ...args: Parameters<XMLHttpRequest["send"]>) {
  this.addEventListener("load", () => {
    try {
      const m = this.__ptRequest;
      const path = m ? capturable(m.url, ORIGIN, m.method, this.getResponseHeader("content-type")) : null;
      if (!path || this.status !== 200) return;
      const body: unknown =
        this.responseType === "json" ? this.response : this.responseType === "" || this.responseType === "text" ? JSON.parse(this.responseText) : null;
      if (body) hand(path, body);
    } catch {
      // As above: the page's own request is never disturbed.
    }
  });
  return pageSend.apply(this, args);
};
