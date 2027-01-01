import { formatInt, formatShare } from "@/lib/format";

export interface AsylumQuarter {
  quarter: string;
  granted: number;
  /** Denied, or sent to an immigration judge: USCIS counts the two together. */
  refused: number;
  completed: number;
}

/** "In July to September 2026, USCIS granted asylum in 14% of the I-589s it decided…", or null when it decided none. */
export function asylumDecidedLine({ quarter, granted, refused, completed }: AsylumQuarter): string | null {
  const decided = granted + refused;
  if (decided <= 0) return null;
  const other = completed - decided;
  return `In ${quarter}, USCIS granted asylum in ${formatShare(granted / decided)} of the I-589s it decided: it granted ${formatInt(granted)}, and denied ${formatInt(refused)} or sent them to an immigration judge.${
    other > 0 ? ` Another ${formatInt(other)} ended some other way, such as a dismissal, and aren't in that share.` : ""
  }`;
}
