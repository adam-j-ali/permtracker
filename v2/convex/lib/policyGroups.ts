/**
 * What a policy alert can follow, on its own so the sign-up forms load nothing else: four groups over the record's
 * document types, and two narrow follows with a form of their own: one country's TPS notices ("tps:SV", on /tps) and
 * USCIS's counts of pending I-485s (on the place in line page and its guide).
 */
export const POLICY_GROUPS = [
  { key: "rules", label: "Rules and presidential orders", words: "rules and presidential orders" },
  { key: "agencies", label: "Agency announcements", words: "agency announcements" },
  { key: "bills", label: "Bills in Congress", words: "bills in Congress" },
  { key: "courts", label: "Court decisions and filings", words: "court decisions and filings" },
] as const;

export type PolicyGroup = (typeof POLICY_GROUPS)[number]["key"];

/** The two ticked to begin with: about three items a week between them. */
export const DEFAULT_GROUPS: readonly PolicyGroup[] = ["rules", "agencies"];

export type TpsFollow = `tps:${string}`;
export const tpsFollow = (country: string): TpsFollow => `tps:${country}`;
export const isTpsFollow = (key: unknown): key is TpsFollow => typeof key === "string" && key.startsWith("tps:");

export const I485_COUNT_FOLLOW = "i485-count";

/** A follow with a form of its own: it joins what an address follows, and picking kinds leaves it alone. */
export type NarrowFollow = TpsFollow | typeof I485_COUNT_FOLLOW;
export const isNarrowFollow = (key: unknown): key is NarrowFollow => key === I485_COUNT_FOLLOW || isTpsFollow(key);
