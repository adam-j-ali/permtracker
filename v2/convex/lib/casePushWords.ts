/**
 * What a DOL case's browser notification says (convex/casePushAlertsSweep.ts): the case's number in the title, and its
 * move below it in the shared sentence (`caseMoveSentence`, convex/lib/alertChangeWords.ts), unnamed so the body never
 * spends a lock screen's few lines repeating the title, cut to what a phone shows, and the case's page.
 * A device can ask to be shown none of it: its service worker swaps the words (src/lib/quietPush.ts), for every push.
 */
import { caseMoveSentence } from "./alertChangeWords";
import { SITE_URL } from "./links";
import type { PushMessage } from "./uscisPushWords";

/** A body longer than this is cut: phones show about three lines, and a status can run long. */
const BODY_MAX = 240;

export function casePush(caseNumber: string, from: string, to: string): PushMessage {
  const sentence = caseMoveSentence({ from, to });
  const body = `${sentence} Tap to open the case.`;
  return {
    title: `${caseNumber} moved`,
    body: body.length <= BODY_MAX ? body : `${body.slice(0, BODY_MAX - 1).trimEnd()}…`,
    tag: `case-${caseNumber}`,
    url: `${SITE_URL}/perm-case-status?case=${encodeURIComponent(caseNumber)}`,
  };
}
