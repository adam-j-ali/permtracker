/**
 * The kinds a policy alert can follow, on their own so the sign-up forms load nothing else: four groups over the
 * record's document types, and one country's TPS notices ("tps:SV"), picked on /tps.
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

/** Whether one country's TPS can be followed: on only while the Privacy Policy names it (policy-covers-switches.test.ts). */
export const TPS_FOLLOW_OPEN: boolean = false;

export type TpsFollow = `tps:${string}`;
export const tpsFollow = (country: string): TpsFollow => `tps:${country}`;
export const isTpsFollow = (key: unknown): key is TpsFollow => typeof key === "string" && key.startsWith("tps:");
