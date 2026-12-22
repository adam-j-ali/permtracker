/**
 * A consulate page's search description (/consular-posts/<post>): what the page holds, led by the post's name.
 * A full sentence once ran to 161 characters for Ho Chi Minh City (Ahrefs, Nov 21 2026), so a long name takes the
 * shorter forms; every form says when interviews are being scheduled and where the pause stands.
 */

import { firstThatFits } from "@/lib/describe";

export function consularDescription(name: string): string {
  return firstThatFits([
    `When NVC is scheduling ${name} interviews for employment, family and immediate relative cases, and where the interview pause stands.`,
    `When NVC is scheduling ${name} interviews for employment and family cases, and where the interview pause stands.`,
    `When NVC is scheduling ${name} interviews, and where the interview pause stands.`,
  ]);
}
