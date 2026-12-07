/**
 * What a USCIS browser notification says: a receipt's move (convex/uscisPushAlerts.ts), or a block's news
 * (convex/blockPushAlerts.ts) in the email's own words, so a notification and an email about one change can't
 * disagree. Every payload is what the service worker shows: a title, a body, a tag that folds repeats of one
 * receipt or block into one notification, and the page a tap opens.
 */
import { blockNews, blockUrl } from "../blockAlerts";
import { receiptMoveSentence } from "./alertChangeWords";
import type { BlockCounts } from "./blockUpdate";
import { receiptPageUrl } from "./uscisWatch";

export interface PushMessage {
  title: string;
  body: string;
  tag: string;
  url: string;
}

/** A body longer than this is cut: phones show about three lines, and a status title can run long. */
const BODY_MAX = 240;

function cut(s: string): string {
  return s.length <= BODY_MAX ? s : `${s.slice(0, BODY_MAX - 1).trimEnd()}…`;
}

export function receiptPush(receipt: string, from: string, to: string): PushMessage {
  return {
    title: `USCIS updated ${receipt}`,
    // Unnamed: the title already names the receipt (convex/lib/alertChangeWords.ts).
    body: cut(`${receiptMoveSentence({ from, to })} Tap to open the receipt.`),
    tag: `receipt-${receipt}`,
    url: receiptPageUrl(receipt),
  };
}

export function blockPush(
  block: string,
  form: string | undefined,
  keys: readonly string[],
  snap: { byForm: Record<string, BlockCounts>; summaryOf?: string; summaryFrom?: string; summaryByForm?: Record<string, BlockCounts> },
): PushMessage {
  const news = blockNews(block, form, keys, snap);
  return {
    title: news.subject,
    body: cut(news.lines.join(" ") || "There's news about this block. Tap to see it."),
    tag: `block-${block}${form ? `-${form}` : ""}`,
    url: blockUrl(block, form),
  };
}
