/**
 * The one line that says when under a green card road standing at the visa bulletin, the I-485 or the consulate, on the
 * home: when the I-485 can be filed (the to-do's own words, doNow.ts), else where the priority date stands against the
 * cutoff (the place-in-line bar's sentence), else what the bulletin needs before it can be read (the road's own note).
 * Every fact is already on the case the caller passes (src/lib/visaAvailability.ts withVisaCurrent).
 */
import { caseRoadView, immediateRelative, type RoadCase } from "@/lib/caseRoadView";
import { i485FilingLine, type DoNowCase } from "@/lib/greenCard/doNow";
import { lineWords, linePicture, type FinalActionReading } from "@/lib/greenCard/pictures";

/** An immediate relative has no yearly limit (INA 201(b)), so there's no priority date to wait for. */
export const IMMEDIATE_RELATIVE_LINE = "A visa number is always available to an immediate relative, so there's no line to wait in.";

const AT = new Set(["visa", "i485", "consular"]);

export function bulletinWhen(c: Record<string, unknown>, today: string): string | null {
  // An asylee's I-485 waits for no visa number.
  if (c.caseBasis === "asylum") return null;
  const now = caseRoadView(c as RoadCase).find((s) => s.state === "now" && AT.has(s.id));
  if (!now) return null;
  const file = i485FilingLine(c as unknown as DoNowCase, today);
  if (file) return file;
  if (immediateRelative(c as RoadCase)) return now.id === "consular" ? IMMEDIATE_RELATIVE_LINE : null;
  const reading = c.visaFinalAction as FinalActionReading | null | undefined;
  const picture = reading ? linePicture(reading) : null;
  return reading && picture ? lineWords(reading, picture) : (now.note ?? null);
}
