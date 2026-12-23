/**
 * One employer's PERM hold answer as a square picture to pass around a chat: the name, whether DOL holds any of its
 * pending cases (yellow, the waiting colour) or none (green), the count and since when, and the day of DOL's record.
 * Drawn in the person's browser from the answer already on their screen, never on the server.
 *
 * The same facts as the share line under the answer (`holdShareLine`): the count and its words are the answer's own
 * parts, and the day is `holdRecordLine`, so the two can't disagree (sharePictures.test.ts). No reason, ever: DOL
 * gives none.
 */
import { HOLD_NO_REASON, holdRecordLine, type HoldAnswer } from "@/lib/employerStages";
import { asciiOnly } from "@/lib/pictureFontMetrics";
import { CHART_FILLS, CONTENT, FIGURE_FOOT, PICTURE_COLORS, SQUARE, framePicture, lastLineFor, pen, wrapWords, type PictureLayout } from "@/lib/pictureFrame";

const C = PICTURE_COLORS;
const X0 = CONTENT.x;
const W = CONTENT.width;

/** Lay out the picture for one employer's answer, `name` as it was picked. */
export function layoutHoldPicture(name: string, answer: HoldAnswer, asOf: string): PictureLayout {
  const p = pen();
  let y = CONTENT.top + 26;
  p.text(X0, y, "PERM cases on hold at DOL", "bold", 30, C.muted);
  y = p.title(y + 14, asciiOnly(name), 88, 56);

  if (answer.kind === "held" && answer.figure) {
    y = p.chip(y + 36, "On hold", CHART_FILLS.yellow!, 40);
    y = p.figure(y + 28, answer.figure.value, "", [asciiOnly(answer.figure.words)], 136);
  } else if (answer.kind === "clear" && answer.detail) {
    y = p.chip(y + 36, "None shown on hold", CHART_FILLS.green!, 40);
    y = p.lines(X0, y + 72, asciiOnly(answer.detail), "body", 40, C.ink, W, 54);
  } else {
    y = p.lines(X0, y + 72, asciiOnly(answer.text), "body", 40, C.ink, W, 54);
  }

  // The day stands at the foot of the card, under an ink rule; a long answer pushes it down and the picture grows.
  const day = wrapWords("bold", 32, holdRecordLine(asOf), W);
  const why = answer.kind === "held" ? wrapWords("body", 30, HOLD_NO_REASON, W) : [];
  const tall = 3 + 52 + (day.length - 1) * 44 + why.length * 42;
  const rule = Math.max(y + 56, lastLineFor(SQUARE) - tall);
  p.rect(X0, rule, W, 3, C.ink);
  y = p.lines(X0, rule + 3 + 52, holdRecordLine(asOf), "bold", 32, C.ink, W, 44);
  if (why.length) y = p.lines(X0, y + 42, HOLD_NO_REASON, "body", 30, C.soft, W, 42);
  return framePicture(p.ops, y, FIGURE_FOOT, SQUARE);
}
