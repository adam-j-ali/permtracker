"use client";

import { IntentLink } from "@/components/ui/intent-link";

import { BarRows } from "@/components/data/BarRows";
import { FinePrint } from "@/components/data/FinePrint";
import { PageSection } from "@/components/data/PageSection";
import { ROW_LINK } from "@/components/entities/caseRows";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { ChoiceBox } from "@/components/ui/time-frame";
import { ListPages } from "@/components/ui/list-pages";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { KIND_WORDS, busiestQuarter, monthShares, type CapExemptDoc, type CapExemptRow } from "@/lib/capExempt";
import { formatInt, formatShare, formatShareOf } from "@/lib/format";
import { searchRows } from "@/lib/search/rowsHref";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { MONTH_ABBR, MONTH_NAMES, longDate } from "@convex/lib/months";

const SHOWN = 25;
const STATES_FIRST = 10;

function monthWord(ym: string): string {
  return MONTH_NAMES[Number(ym.slice(5, 7)) - 1] ?? ym;
}

function abbr(ym: string): string {
  return MONTH_ABBR[Number(ym.slice(5, 7)) - 1] ?? ym;
}

function employerName(r: CapExemptRow, className = "link py-3 sm:py-0") {
  return r.linked ? (
    <IntentLink href={`/perm-employers/${r.slug}`} className={className}>
      {r.name}
    </IntentLink>
  ) : (
    r.name
  );
}

function subLine(r: CapExemptRow): string {
  const parts: string[] = [];
  if (r.kind) parts.push(KIND_WORDS[r.kind].one);
  if (r.state) parts.push(US_STATE_NAMES[r.state] ?? r.state);
  // USCIS's count shows only where its spelling reaches the employer's page; a zero would be a gap, not a fact.
  if (r.uscisAppr > 0) parts.push(`${formatInt(r.uscisAppr)} H-1B approvals from USCIS`);
  return parts.join(", ");
}

function MonthColumns({ doc }: { doc: CapExemptDoc }) {
  const shares = monthShares(doc);
  // Tenths of a percent, so the columns carry whole numbers and one scale serves both charts.
  const tenths = (v: number) => Math.round(v * 1000);
  const scale = Math.max(...shares.flatMap((s) => [tenths(s.exempt), tenths(s.others)]));
  const columns = (pick: "exempt" | "others"): Column[] =>
    shares.map((s) => ({
      key: s.month,
      value: tenths(s[pick]),
      label: `${monthWord(s.month)} ${s.month.slice(0, 4)}`,
      tip: `${monthWord(s.month)} ${s.month.slice(0, 4)}\n${formatShare(s[pick])} of the year's LCAs`,
      top: abbr(s.month)[0],
    }));
  const fy = doc.asOf.lcaFy!;
  const first = `Oct ${fy - 1}`;
  const last = `Sep ${fy}`;
  const ex = busiestQuarter(shares.map((s) => s.exempt));
  const ot = busiestQuarter(shares.map((s) => s.others));
  const span = (q: { start: number }) => `${monthWord(shares[q.start]!.month)} to ${monthWord(shares[q.start + 2]!.month)}`;
  return (
    <>
      <p className="max-w-2xl text-base leading-relaxed">
        Everyone else&apos;s busiest three months, {span(ot)}, held {formatShare(ot.share)} of their year: the lottery&apos;s
        winners file their petitions then. The cap-exempt employers&apos; busiest three held {formatShare(ex.share)}.
      </p>{" "}
      <div className="mt-6 grid grid-cols-1 gap-10 md:grid-cols-2 [&>*]:min-w-0">
        <div>
          <h3 className="font-heading text-lg font-bold">Cap-exempt employers</h3>{" "}
          <ColumnChart
            columns={columns("exempt")}
            label={`Cap-exempt employers' certified H-1B LCAs by month, FY${fy}, as a share of their year`}
            first={first}
            last={last}
            unit="tenths of a percent of the year"
            showMax={false}
            format={(n) => `${n / 10}%`}
            scaleMax={scale}
            className="mt-4"
          />
        </div>{" "}
        <div>
          <h3 className="font-heading text-lg font-bold">Every other employer</h3>{" "}
          <ColumnChart
            columns={columns("others")}
            label={`Every other employer's certified H-1B LCAs by month, FY${fy}, as a share of their year`}
            first={first}
            last={last}
            unit="tenths of a percent of the year"
            showMax={false}
            format={(n) => `${n / 10}%`}
            scaleMax={scale}
            className="mt-4"
          />
        </div>
      </div>
    </>
  );
}

/**
 * The page's LCA figures for one fiscal year (`?fy=`): the newest finished one until a reader picks another. A year
 * that's still running is named as unfinished, and USCIS's approvals show for the newest finished year alone.
 */
export function CapExemptByYear({ doc: newest, search = false }: { doc: CapExemptDoc; search?: boolean }) {
  const asked = Number(useUrlSearchParams().get("fy"));
  const years = newest.years ?? [];
  const picked = years.find((y) => y.fy === asked);
  const doc: CapExemptDoc = picked ? { ...newest, ...picked, asOf: { ...newest.asOf, lcaFy: picked.fy } } : newest;
  const fy = doc.asOf.lcaFy;
  const unfinished = picked ? !picked.finished : false;
  const list = doc.top;
  const rest = list.slice(SHOWN);
  const choices = [...years, ...(newest.asOf.lcaFy !== null ? [{ fy: newest.asOf.lcaFy, finished: true }] : [])].sort(
    (a, b) => b.fy - a.fy,
  );
  return (
    <>
      {years.length > 0 && fy !== null ? (
        <div className="mt-8 flex">
          <ChoiceBox
            label="Fiscal year"
            value={String(fy)}
            onChange={(next) => patchAddress({ fy: next === String(newest.asOf.lcaFy) ? null : next })}
          >
            {choices.map((y) => (
              <option key={y.fy} value={y.fy}>{`FY ${y.fy}${y.finished ? "" : ", unfinished"} `}</option>
            ))}
          </ChoiceBox>
        </div>
      ) : null}{" "}
      {doc.states.length > 0 ? (
        <PageSection
          id="states"
          title="By state"
          lede={`The ${Math.min(STATES_FIRST, doc.states.length)} states with the most certified H-1B LCAs from these employers, of ${doc.statesTotal} with any. ${search && !picked ? " Each opens that state's list." : ""}`}
        >
          <BarRows
            id="cap-states"
            label="Cap-exempt employers' certified H-1B LCAs by state"
            inline
            rows={doc.states.map((s, i) => {
              // The list holds the newest year's employers, so an earlier year's bar opens nothing.
              const href = search && !picked ? searchRows("cap-exempt", { state: s.state }) : undefined;
              const name = US_STATE_NAMES[s.state] ?? s.state;
              return {
                key: s.state,
                label: href ? (
                  <IntentLink href={href} className="link py-3 sm:py-0">
                    {name}
                  </IntentLink>
                ) : (
                  name
                ),
                sub: `${formatInt(s.employers)} employer${s.employers === 1 ? "" : "s"}`,
                value: s.lcas,
                text: formatInt(s.lcas),
                tone: i === 0 ? "primary" : "blue",
                href,
              };
            })}
          />{" "}
          <ListPages listId="cap-states" total={doc.states.length} perPage={STATES_FIRST} phonePerPage={STATES_FIRST} paramKey="states" noun="states" />
        </PageSection>
      ) : null}{" "}
      {unfinished ? (
        <p className="mt-10 max-w-2xl text-base leading-relaxed">
          {`FY ${fy} is unfinished: DOL's files run through ${longDate(picked!.through) ?? picked!.through}, so these figures are the year so far and aren't shared out by month.`}
        </p>
      ) : fy !== null && doc.months.length === 12 ? (
        <PageSection
          id="months"
          title={
            <>
              When they file<span data-fy>, FY{fy}</span>
            </>
          }
          lede={`These employers held ${formatShareOf(doc.lcas, doc.allLcas)} of the year's certified H-1B LCAs. Each month's share of each group's year, October ${fy - 1} to September ${fy}, by the month DOL certified them.`}
        >
          <MonthColumns doc={doc} />
        </PageSection>
      ) : null}{" "}
      <PageSection
        id="employers"
        title="The busiest"
        lede={fy !== null ? `By certified H-1B LCAs in FY${fy}. ${formatInt(doc.withLcas)} of the ${formatInt(doc.employers)} filed at least one.` : undefined}
      >
        <BarRows
          id="cap-busiest"
          label={`Cap-exempt employers by certified H-1B LCAs, FY${fy ?? ""}`}
          rows={list.slice(0, SHOWN).map((r, i) => ({
            key: r.slug,
            label: (
              <>
                <span className="mr-1.5 font-mono tabular-nums text-muted-foreground">{i + 1}</span> {employerName(r)}
              </>
            ),
            sub: subLine(r),
            value: r.lcas,
            text: formatInt(r.lcas),
            tone: i === 0 ? "primary" : "blue",
            tip: [r.name, `${formatInt(r.lcas)} certified H-1B LCAs`, subLine(r), `${formatInt(r.requests)} wage requests saying ACWIA covers it`]
              .filter(Boolean)
              .join("\n"),
          }))}
        />{" "}
        <ListPages listId="cap-busiest" total={Math.min(SHOWN, list.length)} perPage={SHOWN} phonePerPage={8} paramKey="busiest" noun="employers" />{" "}
        {rest.length > 0 ? (
          <FinePrint summary={`The next ${rest.length}`} className="mt-6">
            <PagedTable
              label={`Cap-exempt employers ${SHOWN + 1} to ${list.length}`}
              boxClassName="border-2 border-border"
              tableClassName="w-full border-collapse text-left text-sm sm:min-w-[34rem]"
              noun="employers"
              caption={
                <caption className="sr-only">
                  Cap-exempt employers ranked {SHOWN + 1} to {list.length}<KeepWhole>{" by certified H-1B LCAs"}</KeepWhole>{" "}
                </caption>
              }
              sortParam="sort"
              headClassName="border-b-2 border-border"
              columns={[
                { key: "name", label: "Employer", className: "p-2.5 font-semibold", keys: rest.map((r) => r.name) },
                { key: "lcas", label: "LCAs", className: "p-2.5 text-right font-semibold", keys: rest.map((r) => r.lcas), descending: true },
                { key: "kind", label: "Kind", className: "p-2.5 font-semibold", keys: rest.map((r) => (r.kind ? KIND_WORDS[r.kind].one : null)) },
                { key: "state", label: "State", className: "p-2.5 font-semibold", keys: rest.map((r) => r.state) },
              ]}
              rows={rest.map((r) => (
                    <tr key={r.slug} className="border-b border-border/40 last:border-b-0">
                      <th scope="row" className="p-2.5 font-semibold">
                        {employerName(r, ROW_LINK)}{" "}
                      </th>
                      <td className="p-2.5 text-right font-mono tabular-nums">{formatInt(r.lcas)}{" "}</td>
                      <td className="p-2.5">{r.kind ? KIND_WORDS[r.kind].one : "Not said"}{" "}</td>
                      <td className="p-2.5">{r.state ?? "Not said"}{" "}</td>
                    </tr>
                  ))}
            />
          </FinePrint>
        ) : null}
      </PageSection>
    </>
  );
}
