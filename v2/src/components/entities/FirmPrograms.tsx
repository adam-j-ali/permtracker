import Link from "next/link";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { ChapterFold } from "@/components/entities/ChapterFold";
import { formatInt, formatShareOf } from "@/lib/format";
import type { FirmProgramLine, FirmPrograms as FirmProgramsData } from "@/lib/db/firmPrograms";
import { entityHref } from "@/lib/entityPayload";
import { ROW_LINK } from "@/components/entities/caseRows";
import { KeepWhole } from "@/components/ui/keep-whole";

/** The employers shown before the fold: the rest are one tap away. */
const FIRST = 5;

/**
 * A law firm's H-1B, wage-request and H-2A, H-2B and CW-1 work, beside its
 * PERM record: how many of each it filed for clients, and the employers it
 * filed the most for. Plain server markup; absent when DOL's files name the
 * firm on none of them.
 */


function monthYear(iso: string | null): string | null {
  const m = iso ? /^(\d{4})-(\d{2})/.exec(iso) : null;
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function Column({ label, noun, line }: { label: string; noun: string; line: FirmProgramLine }) {
  const from = monthYear(line.firstDecided);
  const to = monthYear(line.lastDecided);
  const rows: BarRow[] = line.employers.map((e, i) => ({
    key: `${e.slug ?? e.name}-${i}`,
    label: e.slug ? (
      <Link href={entityHref("employer", e.slug)} className={`${ROW_LINK} min-w-0`}>
        {e.name}
      </Link>
    ) : (
      e.name
    ),
    value: e.filings,
    text: formatInt(e.filings),
    tone: "blue",
    tip: `${e.name}\n${formatInt(e.filings)} ${noun}`,
  }));
  // One scale for the whole list, so a folded bar reads against the ones above it.
  const max = Math.max(1, ...line.employers.map((e) => e.filings));
  return (
    <div>
      <h4 className="text-sm font-bold text-muted-foreground">{label}</h4>{" "}
      <p className="mt-2">
        <span className="font-heading text-3xl font-bold tabular-nums">{formatInt(line.filings)}</span>{" "}
        <span className="text-sm text-muted-foreground">
          {noun}
          {line.certified !== null && line.filings > 0
            ? `, ${formatShareOf(line.certified, line.filings)} certified`
            : ""}
        </span>
      </p>{" "}
      {from && to ? (
        <p className="mt-1 text-sm text-muted-foreground">
          Decided {from === to ? `in ${from}` : `from ${from} to ${to}`}.
        </p>
      ) : null}{" "}
      {line.employers.length ? (
        <>
          <p className="mt-4 text-sm font-bold">The employers it filed the most for</p>
          <BarRows className="mt-2" label={`${label}: the employers it filed the most for`} max={max} rows={rows.slice(0, FIRST)} />{" "}
          {rows.length > FIRST ? (
            <ChapterFold summary={`${rows.length - FIRST} more ${rows.length - FIRST === 1 ? "employer" : "employers"}`} className="mt-3">
              <BarRows label={`${label}: more employers`} max={max} rows={rows.slice(FIRST)} />
            </ChapterFold>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function FirmPrograms({ name, data, className = "mt-10" }: { name: string; data: FirmProgramsData | null; className?: string }) {
  if (!data || (!data.lca && !data.pwd && !data.seasonal)) return null;
  return (
    <section className={`${className}`}>
      <h3 className="font-heading text-lg font-bold">Its other work for clients</h3>{" "}
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        <KeepWhole>
          {"The H-1B LCAs, wage requests and H-2A, H-2B and CW-1 applications in DOL's files that name "}
        </KeepWhole>{name}
        {data.spellings > 1 ? `, under ${formatInt(data.spellings)} spellings of its name` : ""}.
      </p>{" "}
      <div
        className={`mt-4 grid grid-cols-1 gap-8 [&>*]:min-w-0 ${
          [data.lca, data.pwd, data.seasonal].filter(Boolean).length >= 3 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2"
        }`}
      >
        {data.lca ? <Column label="H-1B LCAs" noun="LCAs filed for clients" line={data.lca} /> : null}{" "}
        {data.pwd ? <Column label="Prevailing wage requests" noun="wage requests" line={data.pwd} /> : null}{" "}
        {data.seasonal ? <Column label="H-2A, H-2B and CW-1" noun="applications" line={data.seasonal} /> : null}
      </div>
    </section>
  );
}
