/**
 * The number questions people type about silent updates, each answered from the stored figures in words that can be
 * quoted alone: the figure, how many it counts and the day. A question whose figure is missing isn't asked.
 */
import { formatInt } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import { inHundred, type UpdateFigures } from "@/lib/updateFigures";

export interface NumberQuestion {
  id: string;
  q: string;
  a: string;
}

const a = (thing: string) => `${/^[aeiou]/i.test(thing) ? "an" : "a"} ${thing}`;

/**
 * One group's figures as sentences, each with the people and the day. `thing` is what was counted: "update", "silent
 * update", "FTA0 update". The share an approval came after counts updates, so its sentence never reads as an approval rate.
 */
export function updateSentences(f: UpdateFigures, thing = "update"): Partial<Record<"untilApproval" | "gap" | "first" | "after", string>> {
  const { untilApproval: until, gap, first, after } = f;
  const day = longDate(f.asOf);
  const approval = f.next.find((n) => n.step === "approved");
  const wait = approval?.median == null ? "" : ` Where an approval came next, half waited ${formatInt(approval.median)} days or less.`;
  return {
    ...(until
      ? {
          untilApproval: `The typical count was ${formatInt(until.median)} account ${until.median === 1 ? "update" : "updates"}, silent ones and codes together, and half noted ${formatInt(until.p25)} to ${formatInt(until.p75)}: ${formatInt(until.n)} people approved, counted ${day}. People note only some of theirs, and an update doesn't mean an approval is near.`,
        }
      : {}),
    ...(gap ? { gap: `Half of the gaps between two ${thing}s were ${formatInt(gap.median)} days or less, over ${formatInt(gap.n)} gaps people shared, counted ${day}. USCIS sets no schedule, so yours can differ.` } : {}),
    ...(first ? { first: `Half of those who noted ${a(thing)} had the first by day ${formatInt(first.median)} after filing: ${formatInt(first.n)} people, counted ${day}. People who post more often have news.` } : {}),
    ...(after
      ? { after: `There's no set time: about ${inHundred(after.share)} ${thing}s were followed by an approval within ${after.days} days (${formatInt(f.people)} people, counted ${day}). That's a share of updates, so it isn't how many cases are approved.${wait}` }
      : {}),
  };
}

export function numberQuestions({ i485, silent, fta0 }: { i485: UpdateFigures | null; silent: UpdateFigures | null; fta0: UpdateFigures | null }): NumberQuestion[] {
  const quiet = silent && updateSentences(silent, "silent update");
  const asked: [id: string, q: string, a: string | undefined | null][] = [
    ["before-approval", "How many silent updates before an I-485 approval?", i485 && updateSentences(i485).untilApproval],
    ["how-often", "How often do silent updates come?", quiet?.gap],
    ["first-one", "How long after filing is the first one?", quiet?.first],
    ["after-fta0-approval", "How long after FTA0 does a case get approved?", fta0 && updateSentences(fta0, "FTA0 update").after],
  ];
  return asked.flatMap(([id, q, answer]) => (answer ? [{ id, q, a: answer }] : []));
}
