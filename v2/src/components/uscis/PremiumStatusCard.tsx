import { IntentLink } from "@/components/ui/intent-link";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { premiumMeaning, receiptPremiumClock } from "@/lib/premiumSample";
import { I140_PREMIUM_BUSINESS_DAYS, premiumDeadline, type PremiumClockState } from "@convex/lib/perm";
import { longDate, weekdayName } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * A receipt's lookup, when USCIS's page shows a premium status or the sample saw one on the way: what the status means,
 * where the premium clock stands (its last day when the start is known, stopped while an answer is due, or past its
 * last day with nothing shown, so the fee is owed back), and the way to how often USCIS meets it. The clock is the one
 * rule in convex/lib/perm (premiumClock); a start USCIS's words don't date is dated by the page's first showing, so the
 * last day shown is the latest it can be, and the line says so.
 */

const on = (iso: string) => `${weekdayName(iso)}, ${longDate(iso)}`;
const bdays = (n: number) => `${formatInt(n)} business ${n === 1 ? "day" : "days"}`;

function clockLine(state: PremiumClockState, fromFirstLook: boolean, onlyIfFifteen: boolean): string | null {
  const latest = fromFirstLook ? " at the latest" : "";
  const period = bdays(state.days);
  switch (state.phase) {
    case "running":
      if (!state.deadline) return null;
      return `${state.restarts > 0 ? "A new premium period began after the answer. " : ""}USCIS's ${period} end on ${on(state.deadline)}${latest}: by then it approves, denies or asks for evidence, or refunds the premium fee. ${state.daysLeft === 0 ? "That's today." : `${bdays(state.daysLeft ?? 0)} left.`}`;
    case "stopped":
      return `The clock is stopped while USCIS waits for the answer. A new period of ${period} starts the day USCIS receives it.`;
    case "owed":
      if (!state.deadline) return null;
      return `${onlyIfFifteen ? "If it's a 15-day I-140, " : ""}USCIS's ${period} ended on ${on(state.deadline)}${latest} with no approval, denial or evidence request on this page. When that happens, USCIS refunds the premium fee and keeps working the case (8 CFR 106.4(f)(4)), unless it opened a fraud investigation.`;
    default:
      return null;
  }
}

export function PremiumStatusCard({
  form,
  status,
  visits,
  today,
}: {
  form: string | null;
  status: string;
  visits: readonly { status: string; grp: string; firstSeen: string | null; uscOn: string | null }[];
  today: string;
}) {
  const meaning = premiumMeaning(status);
  const clock = receiptPremiumClock(form, visits, today);
  const live = clock && (clock.state.phase === "running" || clock.state.phase === "stopped" || clock.state.phase === "owed");
  if (!meaning && !live) return null;
  // An I-140's class isn't on USCIS's page: the 45-day classes get their own last day beside the 15-day one.
  const longer =
    clock && clock.form === "I-140" && clock.state.periodStart && (clock.state.phase === "running" || clock.state.phase === "owed")
      ? premiumDeadline(clock.state.periodStart, I140_PREMIUM_BUSINESS_DAYS.e13OrNiw)
      : null;
  const line = clock && live ? clockLine(clock.state, clock.fromFirstLook, longer !== null && longer >= today) : null;
  const owed = clock?.state.phase === "owed";
  const slug = clock ? clock.form.toLowerCase() : null;
  return (
    <section aria-labelledby="premium-status-title" className="object mt-8 p-5 sm:p-6">
      <h2 id="premium-status-title" className={SECTION_TITLE}>
        Premium processing on this case
      </h2>{" "}
      {meaning ? <p className="mt-2 max-w-2xl text-lg leading-relaxed">{keepWhole(meaning)}</p> : null}{" "}
      {line ? (
        <p className={`mt-3 max-w-2xl text-base leading-relaxed ${owed ? "font-semibold" : ""}`}>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ) : null}{" "}
      {longer ? (
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          <KeepWhole>
            {`That's the 15-day period most I-140s run. USCIS's page doesn't say the classification: for a national interest waiver or a multinational manager it's 45 business days, to ${on(longer)}.`}
          </KeepWhole>
        </p>
      ) : null}{" "}
      {owed ? (
        <p className="mt-3 max-w-2xl text-base leading-relaxed">
          <KeepWhole>
            {"If no refund notice has come, ask USCIS: call 866-315-5718, its line for a filed I-907, with the receipt number ready (USCIS, “How Do I Request Premium Processing?”, last reviewed November 10, 2026). An I-765 for OPT filed online can send a secure message from the USCIS online account instead."}
          </KeepWhole>
        </p>
      ) : null}{" "}
      {clock?.fromFirstLook && line ? (
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          USCIS&apos;s words don&apos;t date this status, so the clock is counted from the day our sample first saw it, which
          is never earlier than the real day. Business days leave out weekends, federal holidays and
          the days an executive order closes the government.
        </p>
      ) : null}{" "}
      {slug ? (
        <p className="mt-1 text-sm">
          <IntentLink
            href={`/uscis-processing-times/${slug}#premium-sample`}
            className="inline-flex min-h-[44px] items-center font-bold underline underline-offset-2 hover:text-primary"
          >
            {keepWhole(`How often USCIS meets the ${clock?.form} premium clock`)}
          </IntentLink>
        </p>
      ) : null}
    </section>
  );
}
