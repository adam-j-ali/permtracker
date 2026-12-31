import { CalendarCheckIcon, ClockCountdownIcon, LightningIcon, MapPinIcon, SealCheckIcon, UsersIcon } from "@phosphor-icons/react/ssr";

import { Gauge } from "@/components/data/Gauge";
import { RingFigure } from "@/components/data/RingChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Card } from "@/components/uscis/OfficeQuestions";
import { formatInt } from "@/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { approvedShareOfDecisions } from "@convex/lib/approval";

export interface FormAsksProps {
  form: string;
  /** "approved" and "denied" in the form's own words. */
  outcome: { granted: string; refused: string };
  decided: { approved: number; denied: number; when: string } | null;
  premium: { days: number; fee: string | null } | null;
  /** The offices and centers USCIS posts this form's time at, by name. */
  places: { names: readonly string[]; href: string; more: string } | null;
  /** The newest filing month at least half decided. */
  reached: { words: string; href: string } | null;
  /** How long people who posted their dates waited for the step their form page leads with. */
  people: { title: string; figure: string; said: string; href: string } | null;
}

/** What people ask next about a form, each answered from what the page holds; a question with no figure isn't asked. */
export function FormAsks({ form, outcome, decided, premium, places, reached, people }: FormAsksProps) {
  const share = decided ? approvedShareOfDecisions(decided.approved, decided.denied) : null;
  const cards = [
    decided && share !== null ? (
      <Card key="approved" tint="bg-soft-good" icon={<SealCheckIcon weight="duotone" />} q={`Will it be ${outcome.granted}?`} href="#median" more="Every quarter's counts">
        <Gauge className="max-w-52" share={share} color="var(--chart-green)" label={`${formatInt(decided.approved)} ${outcome.granted} of ${formatInt(decided.approved + decided.denied)} decided`}>
          <RingFigure figure={`${Math.floor(share * 10)} in 10`} words={`were ${outcome.granted}`} />
        </Gauge>{" "}
        <p>
          <KeepWhole>{`${formatInt(decided.approved)} ${outcome.granted} and ${formatInt(decided.denied)} ${outcome.refused} in ${decided.when}.`}</KeepWhole>
        </p>
      </Card>
    ) : null,
    premium ? (
      <Card key="premium" tint="bg-soft-wait" icon={<LightningIcon weight="duotone" />} q="Can I pay to go faster?" figure={`${premium.days} business days`} href="/premium-processing" more="How premium processing works">
        <p>
          <KeepWhole>{`Yes, premium processing${premium.fee ? ` for ${premium.fee}` : ""}. USCIS decides or asks for more within that time, or returns the fee.`}</KeepWhole>
        </p>
      </Card>
    ) : null,
    people ? (
      <Card key="people" tint="bg-soft-info" icon={<UsersIcon weight="duotone" />} q={people.title} figure={people.figure} href={people.href} more="What people posted">
        <p>
          <KeepWhole>{people.said}</KeepWhole>
        </p>
      </Card>
    ) : null,
    reached ? (
      <Card key="month" tint="bg-soft-purple" icon={<CalendarCheckIcon weight="duotone" />} q="Has it reached my filing month?" figure={reached.words} href={reached.href} more="Every filing month">
        <p>
          <KeepWhole>{`At least half of the ${form}s filed through this month are decided.`}</KeepWhole>
        </p>
      </Card>
    ) : null,
    places ? (
      <Card key="where" tint="bg-tint" icon={<MapPinIcon weight="duotone" />} q="Where is it decided?" href={places.href} more={places.more}>
        <p>
          <KeepWhole>{`USCIS posts a time for it at ${places.names.slice(0, 3).join(", ")}${places.names.length > 3 ? ` and ${places.names.length - 3} more` : ""}. Your receipt notice says which has yours.`}</KeepWhole>
        </p>
      </Card>
    ) : null,
    <Card key="long" tint="bg-soft-wait" icon={<ClockCountdownIcon weight="duotone" />} q="It's taking too long. What can I do?" href="/tools/uscis-case-inquiry" more="Check if you can ask USCIS yet">
      <ol className="list-decimal space-y-1 pl-5">
        <li>Check your receipt: a letter or a request may be waiting on you.</li>{" "}
        <li>Past USCIS&apos;s posted time, you can ask it about your case.</li>{" "}
        <li>No answer that helps? Your member of Congress can ask for you.</li>
      </ol>
    </Card>,
  ].filter(Boolean);
  return (
    <section id="asks" aria-labelledby="asks-h" className="mt-12 scroll-mt-24">
      <h2 id="asks-h" className={SECTION_TITLE}>
        What people ask next
      </h2>{" "}
      <ul className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2 lg:grid-cols-3">{cards}</ul>
    </section>
  );
}
