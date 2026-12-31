import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import type { ReportedOverview as Overview } from "@/lib/db/communityReports";
import { formatInt } from "@/lib/format";
import { REPORT_KINDS } from "@/lib/reportedCases";
import { officeByCode, officeHref } from "@/lib/uscisOffices";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * Every case people reported, from every source, at a glance (the merged list, src/lib/reportedCases.ts): how many
 * people, how many were in more than one place, where they were reported, and where each slice lives on the site.
 * The timelines shared here stay the page's own checked board below it.
 */
export function ReportedOverview({
  overview,
  counted = null,
}: {
  overview: Overview | null;
  /**
   * Every case the step figures count (the summary's headline): the listed ones here plus the timelines and saved cases
   * their owners shared privately. Two counts that both said "each person once" read as a mistake (Nov 25 2026), so the
   * gap is named.
   */
  counted?: number | null;
}) {
  if (!overview || overview.people === 0) return null;
  const unlisted = counted !== null && counted > overview.people ? counted - overview.people : 0;
  const offices = overview.offices.flatMap((o) => {
    const office = officeByCode(o.office);
    const href = officeHref(o.office);
    return office && href ? [{ ...o, name: office.name, href: `${href}#reported-cases` }] : [];
  });
  const sources: BarRow[] = overview.byKind.map((s) => ({
    key: s.kind,
    label: REPORT_KINDS[s.kind],
    value: s.cases,
    text: formatInt(s.cases),
    tone: s.kind === "site" ? "primary" : "ink",
  }));

  return (
    <section className="mt-10" aria-labelledby="everyone-h">
      <h2 id="everyone-h" className={SECTION_TITLE}>
        Every case people reported, from every source
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
        People report their own dates in many places. Each person counts once here: two
        reports join only when three of their dates match. Only the timelines shared here are checked.
        {unlisted > 0
          ? ` The step figures above also count ${formatInt(unlisted)} more, timelines and saved cases their owners shared privately, which are never listed.`
          : counted !== null && counted < overview.people
            ? " The step figures above count the employment-based cases only; the family-based ones are listed here and never mixed into them."
            : ""}
      </p>{" "}
      <FigureRow className="mt-5">
        <Figure kind="community" label="People's cases" value={formatInt(overview.people)} note="listed, every source, each person once" />
        <Figure kind="community"
          label="I-485s at a USCIS office"
          value={formatInt(offices.reduce((n, o) => n + o.cases, 0))}
          note={offices.length === 1 ? `all at ${offices[0]!.name}` : `at ${formatInt(offices.length)} offices`}
        />
        <Figure kind="community" label="I-140s" value={formatInt(overview.i140s)} note="by category and premium processing" />
        <Figure kind="community" label="Reported in two places or more" value={formatInt(overview.inSeveral)} note="counted once" />
      </FigureRow>{" "}
      <div className="mt-6 grid grid-cols-1 items-start gap-6 md:grid-cols-2 [&>*]:min-w-0">
        <div className="object p-4 sm:p-5">
          <h3 className="font-heading text-lg font-bold">Where they were reported</h3>{" "}
          <p className="mt-1 text-sm text-soft">A case in two kinds of place counts in each.</p>{" "}
          <div className="mt-3">
            <BarRows rows={sources} label="Reported cases by the kind of place they were reported in" />
          </div>
        </div>{" "}
        <div>
          <h3 className="font-heading text-lg font-bold">Where to see them</h3>{" "}
          <p className="mt-2 text-base">
            <Link href="/uscis-processing-times/i-140#reported" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{`I-140s: ${formatInt(overview.i140s)} ${overview.i140s === 1 ? "case" : "cases"}, by category and premium processing`}</KeepWhole>
            </Link>
          </p>{" "}
          <p className="mt-2 text-base text-soft">Each office&apos;s page lists its cases by the day each moved there.</p>{" "}
          <ul id="reported-offices" className="mt-1 text-base">
            {offices.map((o) => (
              <li key={o.office}>
                <IntentLink href={o.href} className="link inline-flex min-h-11 items-center">
                  {`${o.name}: ${formatInt(o.cases)} ${o.cases === 1 ? "case" : "cases"}`}
                </IntentLink>{" "}
              </li>
            ))}
          </ul>{" "}
          <ListPages listId="reported-offices" total={offices.length} perPage={10} phonePerPage={10} paramKey="offices" noun="offices" />
        </div>
      </div>
    </section>
  );
}
