"use client";

import { IntentLink } from "@/components/ui/intent-link";

import { BarRows } from "@/components/data/BarRows";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { HundredPeople } from "@/components/uscis/HundredPeople";
import { keepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { FILED_PARAM } from "@/lib/filedMonths";
import { useUrlPatch, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { oddsLine, orderLine, perHundred, spanDays, startMonth, yearApart, type FormOdds, type OddsMonth, type OpenOddsDoc } from "@/lib/openOdds";
import { formatShareOf } from "@convex/lib/format";
import { marginPoints, marginWords } from "@/lib/floors";
import { formatInt } from "@/lib/format";
import { longDate, monthYear } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

const FORM = "form";
const FILED = "filed";
const month = (m: string) => monthYear(m) ?? m;
/** "Sep 2025", for a box that's half a phone wide. */
const short = (m: string) => `${month(m).slice(0, 3)} ${m.slice(0, 4)}`;

/** One filing month as a hundred people, its number beside its name. */
function Month({ m, form }: { m: OddsMonth; form: string }) {
  const got = perHundred(m.approved, m.waiting);
  const ended = perHundred(m.ended, m.waiting);
  return (
    <div>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-base font-semibold">{`Filed ${month(m.month)}`}</span>{" "}
        <span className="font-heading text-2xl font-bold">{got.words}</span>
      </p>{" "}
      <HundredPeople approved={got.people} ended={ended.people} label={`${form}s filed in ${month(m.month)}: ${got.words} approved`} className="mt-2" />
    </div>
  );
}

const KEY = [
  { name: "Approved", fill: "bg-chart-green" },
  { name: "Still waiting", fill: "bg-chart-yellow" },
  { name: "Ended another way", fill: "bg-chart-red" },
] as const;

/**
 * A person's form and the month they filed, answered with what happened to everyone filed that month who was still
 * waiting, beside the people who filed a year apart from them: whether USCIS is going in order shows itself. It opens
 * on a month that's moving, so there's an answer before anything is picked.
 */
export function OpenOdds({ span, forms }: { span: Pick<OpenOddsDoc, "from" | "to">; forms: readonly (FormOdds & { page?: string })[] }) {
  const params = useUrlSearchParams();
  const patch = useUrlPatch();
  const now = forms.find((f) => f.form === params.get(FORM)) ?? forms[0];
  if (!now) return null;
  const start = startMonth(now);
  const mine = now.months.find((m) => m.month === params.get(FILED)) ?? start;
  const other = yearApart(now, mine);
  const order = orderLine(now);
  const shown = other ? [mine, other] : [mine];
  const red = shown.some((m) => perHundred(m.ended, m.waiting).people > 0);
  const first = now.months[0]!;
  const last = now.months.at(-1)!;
  const day = (iso: string) => longDate(iso) ?? iso;
  return (
    <>
      <div className="object p-5 sm:p-6">
        <div className="grid grid-cols-2 gap-3 sm:flex [&>*]:min-w-0">
          <ChoiceBox label="Your form" value={now.form} onChange={(form) => patch({ [FORM]: form === forms[0]!.form ? null : form, [FILED]: null })}>
            {forms.map((f) => (
              <option key={f.form} value={f.form}>{`${f.form} `}</option>
            ))}
          </ChoiceBox>{" "}
          <ChoiceBox label="Received in" value={mine.month} onChange={(m) => patch({ [FILED]: m === start.month ? null : m })}>
            {[...now.months].reverse().map((m) => (
              <option key={m.month} value={m.month}>{`${short(m.month)} `}</option>
            ))}
          </ChoiceBox>
        </div>{" "}
        <div aria-live="polite" className="mt-6">
          <p className="font-heading text-xl font-bold leading-tight sm:text-2xl">{`Approved in ${formatInt(spanDays(span))} days, of those still waiting`}</p>{" "}
          <div className="mt-4 grid grid-cols-1 gap-x-10 gap-y-6 sm:grid-cols-2">
            {shown.map((m) => (
              <Month key={m.month} m={m} form={now.form} />
            ))}
          </div>{" "}
          <ul aria-label="Key" className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft">
            {KEY.slice(0, red ? 3 : 2).map((k) => (
              <li key={k.name} className="flex items-center gap-2">
                <span aria-hidden="true" className={`inline-block size-3.5 border border-foreground ${k.fill}`} />
                {`${k.name} `}
              </li>
            ))}
          </ul>{" "}
          <p className="mt-4 max-w-2xl text-base leading-relaxed">{keepWhole(oddsLine(span, now.form, mine))}</p>
        </div>
      </div>{" "}
      <section aria-labelledby="odds-months" className="mt-10">
        <h2 id="odds-months" className={SECTION_TITLE}>{`${now.form}s approved, by the month filed`}</h2>{" "}
        {order ? <p className="mt-2 max-w-2xl text-base leading-relaxed">{keepWhole(order)}</p> : null}{" "}
        <ColumnChart
          columns={now.months.map((m) => ({
            key: m.month,
            value: Math.round((1000 * m.approved) / m.waiting) / 10,
            label: month(m.month),
            now: m.month === mine.month,
            tip: `Filed ${month(m.month)}\n${formatInt(m.approved)} of ${formatInt(m.waiting)} waiting were approved (${formatShareOf(m.approved, m.waiting)}, ${marginWords(marginPoints(m.approved, m.waiting)!)})`,
          }))}
          tone="green"
          label={`Share of the ${now.form}s still waiting that were approved, by the month they were filed`}
          first={`Filed ${month(first.month)}`}
          last={month(last.month)}
          unit="% approved"
          format={(n) => `${n}%`}
          showMax={false}
          className="mt-4"
        />{" "}
        {now.page ? (
          <p className="mt-2 text-base">
            <IntentLink href={`${now.page}?${FILED_PARAM}=${mine.month}#sample`} className="link inline-flex min-h-11 items-center font-semibold">{`When the ${now.form}s filed in ${month(mine.month)} are decided`}</IntentLink>
          </p>
        ) : null}
      </section>{" "}
      {now.statuses.length > 1 ? (
        <section aria-labelledby="odds-statuses" className="mt-10">
          <h2 id="odds-statuses" className={SECTION_TITLE}>What their status said first</h2>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed">{keepWhole(`${now.form}s by the status they showed on ${day(span.from)}, and the share approved by ${day(span.to)}.`)}</p>{" "}
          <BarRows
            label={`${now.form}s approved, by the status shown first`}
            rows={now.statuses.map((s) => ({
              key: s.status,
              label: s.status,
              sub: `${formatInt(s.waiting)} cases, ${marginWords(marginPoints(s.approved, s.waiting)!)}`,
              value: (100 * s.approved) / s.waiting,
              text: formatShareOf(s.approved, s.waiting),
              tone: "green" as const,
            }))}
            className="mt-4 max-w-3xl"
          />
        </section>
      ) : null}
    </>
  );
}
