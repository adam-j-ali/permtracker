import { IntentLink } from "@/components/ui/intent-link";

import { cell, countWords, shareApproved, shareSentence } from "@/components/uscis/figurePoints";
import { keepWhole } from "@/components/ui/keep-whole";
import { getHumanitarianPetitions, getWaiverApplications, type HumanitarianFamily, type HumanitarianPetitions, type WaiverApplications } from "@/lib/db/uscisFigures";
import { softFail } from "@/lib/softRead";
import type { UscisFigure } from "@/lib/uscisFigures";
import { formatWholeShare } from "@convex/lib/format";
import { longDate, monthYear } from "@convex/lib/months";

/**
 * Approvals and denials from USCIS's own reports, for an article: the same figures the forms' pages lead with, so no
 * article types a count that ages.
 *
 *   <WaiverNow />
 *   <HumanitarianNow family="u_visa" />
 */

const NOUNS: Record<Exclude<HumanitarianFamily, "sij">, { noun: string; together?: string; href: string; page: string }> = {
  u_visa: { noun: "U visa petitions", together: "victims and family members together", href: "/uscis-processing-times/i-918#u-decisions", page: "the I-918 page" },
  t_visa: { noun: "T visa applications", together: "victims and family members together", href: "/uscis-processing-times/i-914#t-decisions", page: "the I-914 page" },
  vawa: { noun: "VAWA self-petitions", href: "/uscis-processing-times/i-360#vawa-decisions", page: "the I-360 page" },
};

const Unread = ({ href, page }: { href: string; page: string }) => (
  <p className="my-4 text-base text-muted-foreground">
    {"USCIS's counts can't be read right now. They're on "}
    <IntentLink href={href} className="link font-bold">
      {keepWhole(page)}
    </IntentLink>
    .
  </p>
);

function Sentence({ text, asOf, href, more }: { text: string; asOf: string | null; href: string; more: string }) {
  return (
    <p className="my-4 text-base leading-relaxed">
      <span className="font-semibold">{keepWhole(text)}</span>{" "}
      {asOf ? keepWhole(`From USCIS's report through ${asOf}. `) : null}
      <IntentLink href={href} className="link">
        {keepWhole(more)}
      </IntentLink>
      .
    </p>
  );
}

export async function WaiverNow() {
  const href = "/uscis-processing-times/i-601#waivers";
  const data = await getWaiverApplications().catch(softFail<WaiverApplications | null>("UscisCountsNow.waivers", null));
  const newest = data?.history.filter((f) => f.span === "quarter").map((f) => f.period).sort().at(-1);
  const at = (measure: string): UscisFigure | undefined => data?.history.find((f) => f.span === "quarter" && f.period === newest && f.measure === measure);
  const approved = at("approved");
  const denied = at("denied");
  if (!data || !approved || !denied) return <Unread href={href} page="the I-601 page" />;
  const end = longDate(data.report.quarterEnd);
  const said = shareSentence({ cells: { approved: cell(approved), denied: cell(denied) } }, "waiver applications");
  return (
    <Sentence
      text={`In the newest quarter counted, across every waiver form, ${said ?? `USCIS approved ${countWords(approved)} and denied ${countWords(denied)} waiver applications`}.`}
      asOf={end}
      href={href}
      more="Each form's share is on the I-601 page"
    />
  );
}

export async function HumanitarianNow({ family }: { family: Exclude<HumanitarianFamily, "sij"> }) {
  const { noun, together, href, page } = NOUNS[family];
  const data = await getHumanitarianPetitions(family).catch(softFail<HumanitarianPetitions | null>(`UscisCountsNow.${family}`, null));
  const full = data?.petitions.filter((f) => f.item === "all" && f.span === "fiscal_year") ?? [];
  const year = full.map((f) => f.period).sort().at(-1);
  const at = (measure: string, period = year) => full.find((f) => f.period === period && f.measure === measure);
  const approved = at("approved");
  const denied = at("denied");
  if (!approved || !denied || !year) return <Unread href={href} page={page} />;
  const [yes, no] = [at("approved", `${Number(year) - 1}`), at("denied", `${Number(year) - 1}`)];
  const before = yes && no ? shareApproved({ cells: { approved: cell(yes), denied: cell(no) } }) : null;
  const said = shareSentence({ cells: { approved: cell(approved), denied: cell(denied) } }, noun);
  return (
    <Sentence
      text={`In fiscal year ${year}, ${monthYear(`${Number(year) - 1}-10`)} to ${monthYear(`${year}-09`)}, ${said ?? `USCIS approved ${countWords(approved)} and denied ${countWords(denied)} ${noun}`}${together ? `, ${together}` : ""}.${said && before !== null ? ` The year before, it approved ${formatWholeShare(before)}.` : ""}`}
      asOf={null}
      href={href}
      more={`Every year is on ${page}`}
    />
  );
}
