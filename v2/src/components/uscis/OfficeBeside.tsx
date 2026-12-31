import { IntentLink } from "@/components/ui/intent-link";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { ShutOn } from "@/components/ui/phone-fold";
import { PhonePart } from "@/components/ui/phone-part";
import { longDate } from "@convex/lib/months";
import { formatInt } from "@/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { officeHref } from "@/lib/uscisOffices";
import { approvedPer100, middleOf, per100Words, rankOffices, type OfficeRow } from "@/lib/uscisQuarterlyShape";

/** How many of the busiest offices stand beside this one. */
const BUSIEST = 3;

/** Each I-485 group's columns, name and place on the page. */
const GROUPS = {
  employment: { approved: "empApproved", pending: "empPending", name: "Employment-based", id: "beside" },
  family: { approved: "famApproved", pending: "famPending", name: "Family-based", id: "beside-family" },
} as const;

/**
 * One office beside others of its kind, for one group of I-485s: approvals in the quarter for every 100 waiting at its
 * end, here, at the middle office and at the busiest. Draws nothing where this office's own figure can't be worked out.
 */
export function OfficeBeside({
  group,
  offices,
  code,
  name,
  quarterEnd,
  compareHref,
  kind,
  shutOn,
}: {
  group: keyof typeof GROUPS;
  /** What the others are called: "office", or "center" among the service centers. */
  kind: "office" | "center";
  /** Every office of this one's kind (field offices, or service centers), this one among them. */
  offices: readonly OfficeRow[];
  code: string;
  name: string;
  quarterEnd: string;
  compareHref: string;
  /** Where it starts shut: on a phone unless said. */
  shutOn?: ShutOn;
}) {
  const { approved, pending, name: groupName, id } = GROUPS[group];
  const title = `${groupName}, beside other offices`;
  const rate = (o: OfficeRow) => approvedPer100(o[approved] ?? null, o[pending] ?? null);
  const mine = offices.find((o) => o.code === code);
  const own = mine ? rate(mine) : null;
  if (!mine || own === null) return null;
  const middle = middleOf(offices.map(rate).filter((v): v is number => v !== null));
  const busiest = rankOffices(offices, pending, offices.length)
    .filter((o) => o.code !== code && rate(o) !== null)
    .slice(0, BUSIEST);
  if (middle === null || busiest.length === 0) return null;
  const row = (o: OfficeRow, tone: BarRow["tone"]): BarRow => ({
    key: o.code,
    href: o.code === code ? undefined : (officeHref(o.code) ?? undefined),
    label: o.office,
    sub: `${formatInt(o[approved]!)} approved, ${formatInt(o[pending]!)} waiting`,
    value: rate(o),
    text: per100Words(rate(o)!),
    tone,
  });
  const day = longDate(quarterEnd) ?? quarterEnd;
  const rows: BarRow[] = [
    row(mine, "primary"),
    { key: "middle", label: `The middle ${kind}`, sub: "Half do more, half do fewer", value: middle, text: per100Words(middle), tone: "yellow" },
    ...busiest.map((o) => row(o, "blue")),
  ];
  return (
    <PhonePart row shutOn={shutOn} title={title} line={`For every 100 waiting, ${name} approved ${per100Words(own)} in three months. A typical ${kind} approved ${per100Words(middle)}.`}>
      <div className={shutOn === "both" ? "[&>section]:mt-3 [&>section>h2]:sr-only" : "max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only"}>
        <section id={id} className="mt-8 max-w-3xl scroll-mt-24" aria-labelledby={`${id}-h`}>
          <h2 id={`${id}-h`} className={SECTION_TITLE}>
            {title}
          </h2>{" "}
          <p className="mt-2 text-base leading-relaxed text-soft">
            <KeepWhole>{`I-485s approved in the quarter for every 100 still waiting on ${day}. The others shown hold the most.`}</KeepWhole>
          </p>{" "}
          <BarRows className="mt-4" label="Approved for every 100 waiting, by office" rows={rows} />{" "}
          <p className="mt-3 text-base leading-relaxed">
            USCIS can move a case to another office before it&apos;s decided, so an office&apos;s approvals aren&apos;t one case&apos;s
            odds or wait.
          </p>{" "}
          <IntentLink href={compareHref} className="link inline-flex min-h-11 items-center font-bold">
            Set this office beside another
          </IntentLink>
        </section>
      </div>
    </PhonePart>
  );
}
