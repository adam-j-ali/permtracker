import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { keepWhole } from "@/components/ui/keep-whole";
import { MonthOutlook } from "@/components/uscis/MonthOutlook";
import { SpeedBars } from "@/components/uscis/SpeedBars";
import type { CaseLead } from "@/lib/caseAnswer";
import { n400Place } from "@/lib/n400Offices";
import { answerWords, rangeWords } from "@/lib/n400Words";
import { n400OfficeHref } from "@/lib/uscisOffices";
import { monthYear } from "@convex/lib/months";

/** Forms where an office's own counts haven't predicted how long its applicants waited, so only the country's pace is given. */
const NO_OFFICE_PACE: ReadonlySet<string> = new Set(["I-485", "I-130"]);

/** Our own answer, the big one: the office's line or the months ahead. */
export function CaseAnswerLead({ lead, form, filed, office, officeHref }: {
  lead: Exclude<CaseLead, { kind: "posted" }>;
  form: string;
  /** The filing day, "YYYY-MM-DD". */
  filed: string;
  /** The picked office's code, and its own page where it has one. */
  office: string;
  officeHref: string | null;
}) {
  if (lead.kind === "months") {
    return (
      <div className="mt-6" data-answer="">
        <MonthOutlook as="h2" lead view={lead.view} form={form} filed={monthYear(filed.slice(0, 7)) ?? ""} className="max-w-2xl" />{" "}
        {NO_OFFICE_PACE.has(form) ? (
          <p className="mt-3 max-w-2xl text-base leading-relaxed">
            This is the whole country&apos;s pace: an office&apos;s own counts haven&apos;t predicted how long its applicants waited.{" "}
            {officeHref ? <Link href={officeHref} className="link">See your office&apos;s counts</Link> : null}
          </p>
        ) : null}
      </div>
    );
  }
  const place = n400Place(office);
  const href = n400OfficeHref(office);
  return (
    <div className="mt-6" data-answer="">
      <h2 className="font-heading text-lg font-bold">{keepWhole(`When will N-400s filed that day in ${place} be decided?`)}</h2>{" "}
      <p className="mt-1 font-heading text-2xl font-bold sm:text-3xl">{rangeWords(lead.line)}</p>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed">{keepWhole(answerWords(lead.line, place))}</p>{" "}
      <div className="mt-4 max-w-3xl">
        <SpeedBars speeds={lead.line.speeds} from={lead.line.countedTo} label={`When N-400s filed that day in ${place} are decided, at three speeds`} />
      </div>{" "}
      {href ? <IntentLink href={href} className="link mt-2 inline-flex min-h-11 items-center font-semibold">{keepWhole(`How ${place} is doing with N-400s`)}</IntentLink> : null}
    </div>
  );
}
