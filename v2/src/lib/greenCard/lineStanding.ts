import "server-only";

import { GET as bulletinLine } from "@/app/api/bulletin-line/route";
import { bulletinsOf } from "@/lib/bulletinLineHistory";
import { rangeText } from "@/lib/greenCardLine";
import { estimatePriorityDate, type CaseBulletinLine, type ChartKind } from "@/lib/perm";
import type { PlanAnswer } from "@/lib/planQuery";
import { softFail } from "@/lib/softRead";
import { bulletinSentence, chartsOf, i485FilingSentence, type LineReading } from "@/lib/visaAvailability";
import { lineName } from "@convex/lib/bulletinLineNames";
import { longDate, monthYear } from "@convex/lib/months";

/** One bulletin line, every month held and the chart USCIS takes I-485s by, as the case page asks for it; null when it couldn't be read. */
export async function readBulletinLine({ set, category, country }: CaseBulletinLine): Promise<LineReading | null> {
  const res = await bulletinLine(new Request(`http://localhost/api/bulletin-line?set=${set}&category=${category}&country=${country}`)).catch(softFail<Response | null>("lineStanding.bulletin", null));
  return res?.ok ? ((await res.json()) as LineReading) : null;
}

/** A priority date and the bulletin line it's read in. */
export interface StandingAsk {
  priorityDate: string;
  line: Pick<CaseBulletinLine, "category" | "country">;
  /** Null while it hasn't been said whether the green card comes in the US or at a consulate. */
  path: "adjustment" | "consular" | null;
  i485Filed: boolean;
}

/**
 * A priority date against the newest bulletin's two charts, in words: what "is my priority date current?" and "who's
 * ahead of me?" are answered from, for a saved case and for a date said in the chat alike. Without a bulletin that could
 * be read it says so instead of a verdict. `people` is the count ahead, when the line's model has one.
 */
export function lineStanding({ priorityDate, line, path, i485Filed: filed }: StandingAsk, reading: LineReading | null, today: string, people: PlanAnswer["line"] = null): Record<string, unknown> {
  const yours = longDate(priorityDate) ?? priorityDate;
  const name = lineName(line.category, line.country);
  if (!reading?.line) return { yours, line: name, missing: "The visa bulletin couldn't be read just now." };
  const bulletins = bulletinsOf(reading.line);
  const read = (chart: ChartKind) => estimatePriorityDate({ priorityDate, category: line.category, country: line.country, chart, bulletins });
  const [finalAction, datesForFiling] = [read("finalAction"), read("datesForFiling")];
  if (!finalAction.latest || !finalAction.asOfBulletin) return { yours, line: name, missing: "The newest visa bulletin prints no date for this line." };
  const said = ({ latest }: typeof finalAction) =>
    !latest ? null : latest.kind === "date" ? longDate(latest.iso) : latest.kind === "current" ? "Current (everyone)" : "Unavailable (no one)";
  const month = monthYear(finalAction.asOfBulletin) ?? finalAction.asOfBulletin;
  const current = { finalAction: finalAction.isCurrent, datesForFiling: datesForFiling.isCurrent };
  return {
    yours,
    line: name,
    bulletin: month,
    finalActionCutoff: said(finalAction),
    currentForApproval: current.finalAction,
    datesForFilingCutoff: said(datesForFiling),
    currentForFiling: current.datesForFiling,
    whatItMeans:
      bulletinSentence({ path: path ?? undefined, i485Filed: filed, month, current }) ??
      i485FilingSentence({ bulletins, charts: chartsOf(reading), category: line.category, country: line.country, priorityDate, today, pathPicked: !!path }),
    ...(current.finalAction ? { whoIsAhead: `Nobody: ${yours} is current in the ${month} bulletin's Final Action chart, so it no longer waits for a visa number.` } : { whoIsAhead: `Everyone in ${name} whose priority date is earlier than ${yours}, those after the cutoff included.${people ? ` That's ${rangeText(people.peopleAhead.low, people.peopleAhead.high)} people, families counted, worked out from what USCIS and the State Department publish.` : ""}` }),
  };
}
