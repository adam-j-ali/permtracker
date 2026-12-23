/**
 * The questions people type about a law firm, answered from the figures its page already holds.
 *
 * Search Console's queries for the firm pages (three months to Nov 30 2026) add a few words to the firm's name:
 * "<firm> reviews" most, then "<firm> perm", its approval rate, and
 * "alternatives to <firm>". So the page answers four questions in plain sentences that stand alone: the same text is
 * shown on the page and carried in its FAQPage node (the employer pages' pattern, src/lib/employerAnswers.ts).
 *
 * A record, never a review: PERM Tracker collects no reviews of law firms, and the answer says so before it gives
 * the record DOL publishes. A rate the page withholds (too few decisions) isn't printed here either, nor a median the
 * page calls thin, nor a biggest client with too few cases behind it. The firm's name is never given a possessive
 * (no-possessive-on-names.test.ts).
 */
import { BIGGEST_CLIENT_MIN_CASES } from "@/lib/entityPayload";
import { formatApprovalRate, formatInt } from "@/lib/format";
import { CURRENT_PERIOD } from "@/lib/permEras";

export type FirmAnswerId = "reviews" | "cases" | "rate" | "alternatives";

export interface FirmAnswer {
  id: FirmAnswerId;
  /** The question as people ask it, shown as the answer's heading. */
  question: string;
  /** Plain text: printed on the page and carried in the FAQPage node as it is. */
  answer: string;
}

export interface FirmAnswerFacts {
  /** The name the page shows (DOL's, or a withheld firm's label). */
  name: string;
  /** Its PERM cases in the current era (CURRENT_PERIOD), and its rank among `firms` by cases. */
  total: number;
  rank: number;
  firms: number;
  certified: number;
  denied: number;
  /** The certified share of its decisions, or null where the page withholds it. */
  ratePct: number | null;
  medianDays: number | null;
  /** The page's own judgement that the median rests on too few cases to print. */
  thinMedian: boolean;
  /** Its biggest client; named only with BIGGEST_CLIENT_MIN_CASES or more cases behind it, as the page does. */
  topClient: { label: string; n: number } | null;
  /** Firms filing a similar number of cases, as the page lists them. */
  peers: ReadonlyArray<{ name: string }>;
  /** The state the peers share with it, when they're local; null for volume peers from anywhere. */
  peersArea: string | null;
}

const cases = (n: number) => `${formatInt(n)} PERM ${n === 1 ? "case" : "cases"}`;

function list(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function firmAnswers(f: FirmAnswerFacts): FirmAnswer[] {
  const out: FirmAnswer[] = [];
  const decided = f.certified + f.denied;

  // Whole sentences, one fact each: the count, then how its decisions went and how long they took.
  const sentences = [`${f.name} filed ${cases(f.total)} ${CURRENT_PERIOD}.`];
  const rated = f.ratePct != null && decided > 0;
  const median = f.medianDays != null && !f.thinMedian ? `a median of ${formatInt(f.medianDays)} days from filing to decision` : null;
  if (rated) {
    sentences.push(
      `DOL certified ${formatInt(f.certified)} and denied ${formatInt(f.denied)} of those it decided (${formatApprovalRate(f.ratePct! / 100)} certified)${median ? `, with ${median}` : ""}.`,
    );
  } else if (median) {
    sentences.push(`Its cases took ${median}.`);
  }
  if (f.topClient && f.topClient.n >= BIGGEST_CLIENT_MIN_CASES) {
    sentences.push(`Its biggest client is ${f.topClient.label}, with ${cases(f.topClient.n)}.`);
  }
  out.push({
    id: "reviews",
    question: `Reviews of ${f.name}: what does its PERM record show?`,
    answer:
      `PERM Tracker doesn't collect reviews of law firms. It shows the record DOL publishes. ${sentences.join(" ")}` +
      " That record shows how its cases ended. For how a firm treats its clients, ask it for references and look up each attorney with the state bar.",
  });

  out.push({
    id: "cases",
    question: `How many PERM cases does ${f.name} file?`,
    answer: `${cases(f.total)} in DOL's files ${CURRENT_PERIOD}, ranked ${formatInt(f.rank)} of ${formatInt(f.firms)} law firms by cases.`,
  });

  if (f.ratePct != null && decided > 0) {
    out.push({
      id: "rate",
      question: `What share of the PERM cases ${f.name} files does DOL certify?`,
      answer: `DOL certified ${formatApprovalRate(f.ratePct / 100)} of the ${formatInt(decided)} cases it decided ${CURRENT_PERIOD}: ${formatInt(f.certified)} certified and ${formatInt(f.denied)} denied.`,
    });
  }

  const peers = f.peers.map((p) => p.name).filter(Boolean).slice(0, 4);
  if (peers.length >= 2) {
    out.push({
      id: "alternatives",
      question: `Which law firms file PERM cases like ${f.name}?`,
      answer: `Firms${f.peersArea ? ` in ${f.peersArea}` : ""} filing a similar number of PERM cases: ${list(peers)}. Each has its own record on PERM Tracker.`,
    });
  }
  return out;
}
