import { getI485Trend } from "@/lib/db/publicData";
import { getI485Offices, getUscisFormMedian } from "@/lib/db/uscisQuarterly";
import { rankByBacklog } from "@/lib/fieldOfficeRanking";
import { monthsPhrase, quarterMonths } from "@/lib/uscisQuarterlyShape";
import Link from "next/link";
import type { ReactNode } from "react";

import { UniversalCaseBox } from "@/components/search/UniversalCaseBox";
import { buttonVariants } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import { CONSULAR_PAUSE, pauseActive } from "@/lib/consular/facts";
import { getReportedSummary } from "@/lib/db/reportedSummary";
import { formatInt } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { windowText } from "@/lib/reportedSummary";
import { longDate } from "@convex/lib/months";

/**
 * The answer at the top of an article whose title asks a question: one line and the next thing to do, above the
 * article's summary, so both are on a phone's first screen. A figure in the line is read from the data the article
 * already shows, never typed, and a line with no figure to read isn't drawn.
 */

function Answer({ line, more, href, label, box }: { line?: ReactNode; more?: ReactNode; href?: string; label?: string; box?: boolean }) {
  return (
    <div className="mt-4 max-w-2xl">
      {line ? (
        <p className="text-lg leading-relaxed text-foreground" data-answer="">
          {line}
        </p>
      ) : null}{" "}
      {more ? <p className="mt-2 text-base leading-relaxed text-soft">{more}</p> : null}{" "}
      {href ? (
        <Link href={href} className={`${buttonVariants()} mt-3`}>
          {label}
        </Link>
      ) : null}
      {/* The article's case box, up here instead of under the picture: the box is the answer. */}
      {box ? <UniversalCaseBox className="mt-3 w-full" source="article-top" flatFinder /> : null}
    </div>
  );
}

async function transferredAnswer() {
  const summary = await getReportedSummary().catch(softFail("ArticleAnswer.transferred", null));
  const move = summary?.steps.find((s) => s.id === "i485-office")?.median;
  const card = summary?.steps.find((s) => s.id === "office-gc")?.median;
  if (move == null || card == null) return null;
  return (
    <Answer
      line={keepWhole(
        `Half of the people who reported it had the move within ${formatInt(move)} days of filing, and the green card within ${formatInt(card)} days of the move.`,
      )}
      href="/uscis-case-status"
      label="Check my receipt"
    />
  );
}

async function timelineAnswer() {
  const summary = await getReportedSummary().catch(softFail("ArticleAnswer.timeline", null));
  const s = summary?.steps.find((x) => x.id === "i485-gc");
  if (!s || s.median === null) return null;
  return (
    <Answer
      line={keepWhole(
        `Half of the reported cases approved in ${windowText(s.windowDays)} took ${formatInt(s.median)} days or less from filing. Each step is below.`,
      )}
      href="/uscis-case-status"
      label="Check my receipt"
    />
  );
}

async function interviewAnswer() {
  const summary = await getReportedSummary().catch(softFail("ArticleAnswer.interview", null));
  const decided = summary?.steps.find((x) => x.id === "interview-gc");
  const card = summary?.steps.find((x) => x.id === "gc-card");
  if (!decided || !card || decided.median === null || card.median === null) return null;
  return (
    <Answer
      line={keepWhole(
        `Half of the people who reported it had approval within ${formatInt(decided.median)} days of the interview, and the card within ${formatInt(card.median)} days of approval.`,
      )}
      // The spread beside the middle case, so a few days never reads as what to expect.
      more={
        typeof decided.p90 === "number"
          ? `Cases approved in ${windowText(decided.windowDays)}: 9 in 10 within ${formatInt(decided.p90)} days of the interview.`
          : null
      }
      href="/uscis-case-status"
      label="Check my receipt"
    />
  );
}

async function i140Answer() {
  const times = await getUscisFormMedian("I-140").catch(softFail("ArticleAnswer.i140", null));
  if (!times) return null;
  return (
    <Answer
      line={keepWhole(
        `Premium processing means USCIS acts on an I-140 within 15 or 45 business days. USCIS decided half its I-140s within ${monthsPhrase(times.medianMonths)} (${quarterMonths(times.fy, times.quarter)}).`,
      )}
      href="/uscis-case-status"
      label="Check my receipt"
    />
  );
}

async function fieldOfficeAnswer() {
  const data = await getI485Offices().catch(softFail("ArticleAnswer.fieldOffice", null));
  if (!data) return null;
  const ranked = rankByBacklog(data.offices).filter((x) => !x.serviceCenter);
  const [a, b] = ranked;
  const c = ranked.at(-1);
  if (!a || !b || !c) return null;
  return (
    <Answer
      line={keepWhole(
        `${a.name} and ${b.name} held the smallest employment-based I-485 backlog per decision, ${quarterMonths(data.fy, data.quarter)}. ${c.name} held the largest.`,
      )}
      href="/i485-by-field-office"
      label="Find your office"
    />
  );
}

async function inventoryAnswer() {
  const latest = (await getI485Trend().catch(softFail("ArticleAnswer.inventory", []))).at(-1);
  if (!latest) return null;
  return (
    <Answer
      line={keepWhole(
        `USCIS's ${longDate(latest.asOf)} release counted ${formatInt(latest.total)} pending employment-based I-485s. Enter your priority date to see who's ahead.`,
      )}
      href="/tools/i485-queue-position"
      label="See my place in line"
    />
  );
}

/** "Still" is said with the day the record was last checked, and nothing once the pause has ended. */
function pauseAnswer() {
  if (!pauseActive(CONSULAR_PAUSE)) return null;
  return (
    <Answer
      line={keepWhole(
        `Interviews are still paused at most consulates, and State has named no end date (checked ${longDate(CONSULAR_PAUSE.checked)}).`,
      )}
      href="/consular-posts"
      label="Find your consulate"
    />
  );
}

const ANSWERS: Record<string, () => ReactNode | Promise<ReactNode>> = {
  "guides/uscis-silent-updates": () => (
    <Answer
      line={keepWhole(
        "A silent update is a new date or code in your USCIS account while the public status stays the same. It isn't a decision.",
      )}
      href="/uscis-account-reader"
      label="Read your account's codes"
    />
  ),
  "guides/i485-transferred-to-field-office": transferredAnswer,
  "guides/find-your-lca-without-the-number": () => (
    <Answer line={keepWhole("Type your employer's name to find your LCA, pending ones included. You don't need the case number.")} box />
  ),
  "guides/i485-timeline-each-step": timelineAnswer,
  "guides/immigrant-visa-interview-pause": pauseAnswer,
  "guides/i485-interview-to-green-card": interviewAnswer,
  "guides/look-up-an-lca-by-number": () => (
    <Answer line={keepWhole("Paste your I-200 or I-203 number below to see DOL's status. No number? Search your employer's name.")} box />
  ),
  "guides/i140-processing-times-and-premium": i140Answer,
  "guides/fastest-field-office-eb-i485": fieldOfficeAnswer,
  "guides/i485-inventory-month-by-month": inventoryAnswer,
  "guides/uscis-congressional-inquiry": () => (
    <Answer
      line={keepWhole("Ask once your case is past USCIS's normal processing time. Try USCIS's online inquiry first, then your representative or senator.")}
      href="/tools/uscis-case-inquiry"
      label="See when I can ask"
    />
  ),
  "blog/final-h1b-perm-wage-rule": () => <Answer href="/tools/wage-levels" label="Check my job's wage level" />,
  "guides/perm-appeal-reconsideration-balca": () => (
    <Answer
      line={keepWhole("The employer has 30 days from a PERM denial to ask for reconsideration or BALCA review, one or the other.")}
      href="/perm-case-status"
      label="Email me when DOL moves my case"
    />
  ),
  "guides/find-your-dol-case-number": () => (
    <Answer line={keepWhole("Type your employer's name to find your PERM, wage request or LCA number. No lawyer needed.")} box />
  ),
};

/** The articles whose answer carries the case box, so the layout doesn't draw it a second time under the header. */
const OWN_BOX = new Set([
  "guides/find-your-lca-without-the-number",
  "guides/look-up-an-lca-by-number",
  "guides/find-your-dol-case-number",
]);

export function answerHoldsBox(type: string, slug: string): boolean {
  return OWN_BOX.has(`${type}/${slug}`);
}

/** Awaited by the page, so the layout stays a plain component. */
export async function articleAnswer(type: string, slug: string): Promise<ReactNode> {
  return (await ANSWERS[`${type}/${slug}`]?.()) ?? null;
}
