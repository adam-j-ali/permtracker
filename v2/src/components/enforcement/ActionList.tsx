import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowSquareOutIcon, ProhibitIcon } from "@phosphor-icons/react/ssr";

import { MonthFold } from "@/components/content/MonthFold";
import { FinePrint } from "@/components/data/FinePrint";
import { ROW_LINK } from "@/components/entities/caseRows";
import { entityHref } from "@/lib/entityPayload";
import { formatInt } from "@/lib/format";
import { monthYear, shortDate } from "@convex/lib/months";
import { barLine, type EnforcementAction, type EnforcementKind } from "@/lib/enforcement/actions";
import type { SponsorRecord } from "@/lib/db/sponsorRecords";
import { PROGRAM_LANES } from "./SettlementBars";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";

/**
 * Every action, newest first: the day and what kind of action, the company and what it did, the money and
 * any bar, and beside it what DOL's own record shows for the company (its PERM filings, its newest one, what
 * still waits, and the H-1B LCAs it has filed since the action was announced). The record is DOL's; the
 * action is DOJ's or DOL's; the page joins them and says nothing more.
 */

const KIND: Record<EnforcementKind, string> = { settlement: "Settlement", lawsuit: "Lawsuit", suspension: "Suspension" };
const money = (n: number) => `$${formatInt(n)}`;

export function ActionList({
  actions,
  records,
}: {
  actions: readonly EnforcementAction[];
  records: ReadonlyMap<string, SponsorRecord>;
}) {
  const newestFirst = [...actions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const months = new Map<string, EnforcementAction[]>();
  for (const a of newestFirst) months.set(a.date.slice(0, 7), [...(months.get(a.date.slice(0, 7)) ?? []), a]);
  const card = (a: EnforcementAction) => {
        const lane = PROGRAM_LANES.find((l) => l.program === a.program);
        return (
          <li
              key={a.id}
              id={a.id}
              className="grid scroll-mt-28 grid-cols-1 gap-4 border-2 border-border bg-card p-5 [&>*]:min-w-0 lg:grid-cols-[9rem_1fr_17rem]"
            >
              <div>
                <p className="font-heading text-lg font-bold tabular-nums">{shortDate(a.date)}</p>{" "}
                <p className="mt-1 flex flex-wrap gap-1.5">
                  <span className="border-2 border-border bg-tint px-2 text-sm font-semibold">{KIND[a.kind]}</span>{" "}
                  <span className={`border-2 border-foreground px-2 text-sm font-semibold text-black ${lane?.fill ?? ""}`}>
                    {a.program === "temporary visas" ? "Visa-only ads" : a.program}
                  </span>
                </p>
              </div>{" "}
              <div>
                <h3 className="font-heading text-xl font-bold leading-snug">
                  {a.company}
                  {/* One company can have several actions; the kind and day keep each heading its own. */}
                  <span className="sr-only">{`, ${KIND[a.kind].toLowerCase()}, ${shortDate(a.date)}`}</span>
                </h3>{" "}
                {a.place ? <p className="text-sm text-muted-foreground">{a.place}</p> : null}{" "}
                <p className="mt-2 text-base leading-relaxed">{keepWhole(a.conduct)}</p>{" "}
                {a.civilPenalty || a.backPay ? (
                  <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-base">
                    {a.civilPenalty ? (
                      <div>
                        <dt className="inline text-muted-foreground">Civil penalty </dt>{" "}
                        <dd className="inline font-bold tabular-nums">{money(a.civilPenalty)}</dd>
                      </div>
                    ) : null}{" "}
                    {a.backPay ? (
                      <div>
                        <dt className="inline text-muted-foreground">{a.backPayIsFund ? "Fund for workers " : "Back pay "}</dt>{" "}
                        <dd className="inline font-bold tabular-nums">{money(a.backPay)}</dd>
                      </div>
                    ) : null}{" "}
                    {a.termYears ? (
                      <div>
                        <dt className="inline text-muted-foreground">Term </dt>{" "}
                        <dd className="inline font-bold">{`${a.termYears} years`}</dd>
                      </div>
                    ) : null}
                  </dl>
                ) : null}{" "}
                {a.bar ? (
                  <div className="mt-3 flex gap-3 border-2 border-l-8 border-data-bad-ink bg-card p-3">
                    <ProhibitIcon className="mt-0.5 size-5 shrink-0 text-data-bad-ink" aria-hidden="true" />
                    <div>
                      <p className="font-bold">{barLine(a.bar)}</p>{" "}
                      <FinePrint summary="In its own words" className="mt-1">
                        <p>
                          <q>{a.bar.words}</q>
                        </p>
                      </FinePrint>
                    </div>
                  </div>
                ) : null}{" "}
                <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
                  {a.sources.map((s) => (
                    <Fragment key={s.url}>
                      {" "}
                      <li>
                        <a href={s.url} target="_blank" rel="noopener" className={`${ROW_LINK} gap-1 text-sm`}>
                          {keepWhole(s.label)}
                          <ArrowSquareOutIcon className="size-3.5" aria-hidden="true" />
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      </li>
                    </Fragment>
                  ))}
                </ul>
              </div>{" "}
              <Record action={a} records={records} />
          </li>
        );
  };
  return (
    <div className="mt-6">
      {[...months].map(([month, inMonth], i) => {
        const list = (
          <ol className="mb-4 space-y-4">
            {inMonth.map((a) => (
              <Fragment key={a.id}>
                {" "}
                {card(a)}
              </Fragment>
            ))}
          </ol>
        );
        // The newest month stays open on a phone; each earlier one folds under its name.
        return (
          <Fragment key={month}>
            {" "}
            {i === 0 ? list : <MonthFold month={`${monthYear(month)} (${inMonth.length})`}>{list}</MonthFold>}
          </Fragment>
        );
      })}
    </div>
  );
}

function Record({ action, records }: { action: EnforcementAction; records: ReadonlyMap<string, SponsorRecord> }) {
  const pages = action.pages ?? [];
  if (!pages.length) {
    return (
      <div className="bg-tint p-4 text-sm text-muted-foreground">
        No page here: DOL&apos;s records hold no filing under this name.
      </div>
    );
  }
  return (
    <div className="space-y-3 bg-tint p-4">
      <p className="text-sm font-bold">In DOL&apos;s record</p>{" "}
      {pages.map((slug) => {
        const r = records.get(slug);
        return (
          <div key={slug} className="text-sm">
            <IntentLink href={entityHref("employer", slug)} className={`${ROW_LINK} font-semibold`}>
              {r?.name ?? slug}
            </IntentLink>{" "}
            {r ? (
              <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 tabular-nums">
                <dt className="text-muted-foreground">Decided in DOL&apos;s quarterly files</dt>{" "}
                <dd className="text-right font-semibold">{r.perm === null ? "none" : formatInt(r.perm)}</dd>{" "}
                <dt className="text-muted-foreground">Newest PERM filing</dt>{" "}
                <dd className="text-right font-semibold">{r.lastPerm ? shortDate(r.lastPerm) : "none"}</dd>{" "}
                <dt className="text-muted-foreground">Waiting at DOL</dt>{" "}
                <dd className="text-right font-semibold">{formatInt(r.waiting)}</dd>{" "}
                <dt className="text-muted-foreground"><KeepWhole>{`H-1B LCAs since ${shortDate(r.since)}`}</KeepWhole></dt>{" "}
                <dd className="text-right font-semibold">{formatInt(r.lcaSince)}</dd>
              </dl>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
