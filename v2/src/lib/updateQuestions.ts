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

export function numberQuestions({ i485, silent, fta0 }: { i485: UpdateFigures | null; silent: UpdateFigures | null; fta0: UpdateFigures | null }): NumberQuestion[] {
  const out: NumberQuestion[] = [];
  const until = i485?.untilApproval;
  if (i485 && until) {
    out.push({
      id: "before-approval",
      q: "How many silent updates before an I-485 approval?",
      a: `The middle was ${formatInt(until.median)} account ${until.median === 1 ? "update" : "updates"}, silent ones and codes together, and half noted ${formatInt(until.p25)} to ${formatInt(until.p75)}: ${formatInt(until.n)} people approved, counted ${longDate(i485.asOf)}. People note only some of theirs, and an update doesn't mean an approval is near.`,
    });
  }
  if (silent?.gap) {
    out.push({
      id: "how-often",
      q: "How often do silent updates come?",
      a: `The middle gap between two silent updates was ${formatInt(silent.gap.median)} days, over ${formatInt(silent.gap.n)} gaps people shared, counted ${longDate(silent.asOf)}. USCIS sets no schedule, so yours can differ.`,
    });
  }
  if (silent?.first) {
    out.push({
      id: "first-one",
      q: "How long after filing is the first one?",
      a: `Half of those who noted a silent update had the first by day ${formatInt(silent.first.median)} after filing: ${formatInt(silent.first.n)} people, counted ${longDate(silent.asOf)}. People who post more often have news.`,
    });
  }
  const after = fta0?.after;
  if (fta0 && after) {
    const approval = fta0.next.find((n) => n.step === "approved");
    const wait = approval?.median == null ? "" : ` Where an approval came next, the middle wait was ${formatInt(approval.median)} days.`;
    out.push({
      id: "after-fta0-approval",
      q: "How long after FTA0 does a case get approved?",
      a: `There's no set time: about ${inHundred(after.share)} FTA0 updates were followed by an approval within ${after.days} days (${formatInt(fta0.people)} people, counted ${longDate(fta0.asOf)}).${wait}`,
    });
  }
  return out;
}
