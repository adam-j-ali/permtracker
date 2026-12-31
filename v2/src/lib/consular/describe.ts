/**
 * A consulate page's search description (/consular-posts/<post>): what the page holds, led by the post's name.
 * A full sentence once ran to 161 characters for Ho Chi Minh City (Ahrefs, Nov 21 2026), so a long name takes the
 * shorter forms; every form says when interviews are being scheduled and where the pause stands.
 */

import { firstThatFits } from "@/lib/describe";

export function consularDescription(name: string, shut = false): string {
  if (shut)
    return firstThatFits([
      `${name} isn't holding immigrant visa interviews now. Where State sends those cases, and the months NVC showed scheduling there.`,
      `${name} isn't holding immigrant visa interviews now. Where State sends those cases.`,
    ]);
  return firstThatFits([
    `When NVC is scheduling ${name} interviews for employment, family and immediate relative cases, and where the interview pause stands.`,
    `When NVC is scheduling ${name} interviews for employment and family cases, and where the interview pause stands.`,
    `When NVC is scheduling ${name} interviews, and where the interview pause stands.`,
  ]);
}

/** The heading of a consulate that issues work, student and visitor visas alone. */
export const workPostHeading = (name: string): string => `${name}: work, student and visitor visas`;

/** The same for a consulate that issues work, student and visitor visas alone. */
export function workPostDescription(name: string): string {
  return firstThatFits([
    `The US consulate in ${name}: the next work, student and visitor visa interviews, how long a 221(g) takes there, and the visas it issued each month.`,
    `The US consulate in ${name}: the next visa interviews, how long a 221(g) takes there, and the visas it issued each month.`,
    `The US consulate in ${name}: the next visa interviews and the visas it issued.`,
  ]);
}
