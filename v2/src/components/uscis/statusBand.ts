import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";

/** A kind's heading band, by the status colour code; a kind with no colour of its own takes ink. */
export function headingBand(kind: string): string {
  const tint = SAMPLE_GROUP_TINT[kind] ?? "flat";
  return tint === "flat" ? "bg-foreground text-background dark:bg-muted dark:text-foreground" : CASE_STATUS_FILL[tint];
}
