/**
 * The words for a CSPA answer: the verdict and the doubts about the dates sent. The calculator page draws them and the
 * API's date answer says them, so the two can't word one result differently. The arithmetic is `calculateCspa`.
 */
import type { Age, CspaResult } from "@/lib/perm";

export const long = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

export function ageWords(a: Age): string {
  const part = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return [part(a.years, "year"), part(a.months, "month"), part(a.days, "day")].join(", ");
}

export type CspaTone = "good" | "bad" | "wait";

/** The answer in one line, and a sentence under it saying what it rests on. */
/** `sought` is the filing date the reader entered, when it's a date. */
export function cspaVerdict(r: CspaResult, pd: string, sought: string | null, ifFiled = ""): { tone: CspaTone; head: string; body: string } {
  const w = r.counted;
  const lastDay = r.lastQualifyingDay ? long(r.lastQualifyingDay) : null;
  switch (r.status) {
    case "pending-petition":
      return {
        tone: "wait",
        head: "The petition is still pending",
        body: `Every day it waits comes off the child's age. Approved today, a visa would have to become available by ${long(r.lastQualifyingDayIfApprovedToday!)} for the child to count as under 21, and that day moves later each day it waits.`,
      };
    case "not-yet-available":
      return {
        tone: "wait",
        head: `Under 21 if a visa is available by ${lastDay}`,
        body: `The Final Action chart hasn't reached a priority date of ${long(pd)} since the petition was approved. A bulletin month starting on or before ${lastDay} that shows it current keeps the child under 21. Then the child has a year to file.`,
      };
    case "filed-waiting":
      return {
        tone: "wait",
        head: `Filed. Under 21 if the Final Action chart reaches the date by ${lastDay}`,
        body: "Filing counts as seeking to acquire, so the one-year rule is met. The age is fixed on the first day the Final Action chart shows the priority date current.",
      };
    case "open":
      return w!.underTwentyOne
        ? {
            tone: "good",
            head: `Under 21 if the child files by ${long(w!.seekBy)}`,
            body: `The visa counted as available on ${long(w!.availableFrom)}, so the CSPA age is ${ageWords(w!.cspaAge!)}. Filing within a year of that day fixes it.`,
          }
        : {
            tone: "bad",
            head: `21 or over on this availability: ${ageWords(w!.cspaAge!)}`,
            body: `The visa counted as available on ${long(w!.availableFrom)}. Less the days the petition was pending, the child was already 21.`,
          };
    case "locked":
      return w!.underTwentyOne
        ? {
            tone: "good",
            head: `Counts as a child: CSPA age ${ageWords(w!.cspaAge!)}`,
            body: `The age was fixed on ${long(w!.availableFrom)}, the day the visa counted as available, and the child sought to acquire within the year. It holds through the decision as long as the child stays unmarried.`,
          }
        : {
            tone: "bad",
            head: `Aged out: CSPA age ${ageWords(w!.cspaAge!)}`,
            body: `On ${long(w!.availableFrom)}, the day the visa counted as available, the child was 21 or over even after the pending days came off.`,
          };
    case "lost":
      return {
        tone: "bad",
        head: "The year to file passed",
        body: sought
          ? `The visa was available every month from ${long(w!.availableFrom)} through ${long(w!.seekBy)}, and the child filed on ${long(sought)}, after that year ended. The CSPA age no longer applies unless USCIS finds extraordinary circumstances.`
          : `The visa was available every month from ${long(w!.availableFrom)} through ${long(w!.seekBy)}. If the child filed nothing in that year, the CSPA age no longer applies unless USCIS finds extraordinary circumstances.${ifFiled}`,
      };
  }
}

/** The doubts about the dates themselves, shown with the answer. */
export function cspaDateWarnings({ birth, filed, pd, sought, today }: { birth: string; filed: string; pd: string; sought: string | null; today: string }): string[] {
  const warnings: string[] = [];
  if (pd > filed) warnings.push("The priority date is after the petition's receipt date. A priority date is usually the receipt date or earlier, so check both.");
  if (birth > filed) warnings.push("The child was born after the petition was filed. A child born later can still be a derivative, and the arithmetic below is the same.");
  if (sought && sought > today) warnings.push("The filing date is in the future. The answer below assumes the child files then.");
  return warnings;
}
