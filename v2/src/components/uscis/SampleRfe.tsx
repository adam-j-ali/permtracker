import Link from "next/link";

import { CaveatFold } from "@/components/ui/note";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { marginWords } from "@/lib/floors";
import { formatInt } from "@/lib/format";
import { rfeMargin, rfeMonths, rfeWait, type RfeWait, type SampleRfeDoc } from "@/lib/rfeSample";
import { monthYear } from "@convex/lib/months";
import type { StepTimesDoc } from "@/lib/uscisSteps";
import { SECTION_TITLE } from "@/lib/pageTitle";

const one = (n: number) => `${n.toFixed(1)}%`;

function waitWords(w: RfeWait): string {
  if (w.kind === "by") {
    return `Of ${formatInt(w.watched)} requests we followed for ${w.days} days, ${one(w.pct)} had a decision by then, ${marginWords(w.margin)}.`;
  }
  const range =
    w.low !== null && w.high !== null
      ? `, likely ${w.low} to ${w.high}`
      : w.low !== null
        ? `, likely ${w.low} or more`
        : "";
  return `Half had a decision within ${w.days} days of the request${range}, from ${formatInt(w.watched)} requests we followed.`;
}

const PARTS = [
  { key: "approved", label: "Approved", fill: "bg-data-good-ink" },
  { key: "ended", label: "Ended another way", fill: "bg-data-bad-ink" },
  { key: "open", label: "Still open", fill: "bg-background" },
] as const;

/** What became of each month's I-140 requests: one bar a month, then the same in words. */
function RfeMonths({ doc, since }: { doc: SampleRfeDoc; since: string | null }) {
  const months = rfeMonths(doc);
  if (months.length === 0) return null;
  return (
    <div id="i-140-by-month" className="mt-10 scroll-mt-24">
      <h3 className="font-heading text-xl font-bold">
        <KeepWhole>{"What became of each month's I-140 evidence requests"}</KeepWhole>
      </h3>{" "}
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {PARTS.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`inline-block size-3 border border-foreground/40 ${p.fill}`} />{" "}
            <span>{`${p.label} `}</span>
          </li>
        ))}
      </ul>{" "}
      <ul className="mt-4 max-w-3xl space-y-5">
        {months.map((m) => (
          <li key={m.month}>
            <h4 className="font-bold">{monthYear(m.month) ?? m.month}</h4>{" "}
            <div aria-hidden="true" className="mt-1 flex h-5 gap-[2px] border-2 border-foreground bg-background">
              {PARTS.map((p) => (m[p.key] > 0 ? <div key={p.key} className={`h-full ${p.fill}`} style={{ width: `${(m[p.key] / m.requests) * 100}%` }} /> : null))}
            </div>{" "}
            <p className="mt-2 text-base leading-relaxed">{m.line}</p>
          </li>
        ))}
      </ul>{" "}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
        <KeepWhole>
          {`From the I-140s we check on USCIS's Case Status page. We count the requests we saw arrive${since ? ` since ${formatAsOf(since)}` : ""}, and a notice of intent to deny counts as one. An older request is left out: a case decided before our first look shows only its decision, so we'd see mostly the slow ones. We give the share approved once half of a month's requests are decided, because the quickest decisions come first.`}
        </KeepWhole>
      </p>
    </div>
  );
}

/** How often each form's cases in our sample showed a request for evidence, and the days from it to a decision. */
export function SampleRfe({ doc, steps }: { doc: SampleRfeDoc | null; steps: StepTimesDoc | null }) {
  if (!doc || doc.forms.length === 0) return null;
  const top = Math.max(...doc.forms.map((f) => f.high));
  return (
    <section id="our-sample" className="mt-12 scroll-mt-24" aria-labelledby="our-sample-title">
      <h2 id="our-sample-title" className={SECTION_TITLE}>
        <KeepWhole>{"I-140, I-485, I-765 and I-130, from our own sample"}</KeepWhole>
      </h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed">
        <KeepWhole>
          {`USCIS doesn't publish these. They're the share of the cases we check on USCIS's Case Status page that have shown a request for evidence, as of ${formatAsOf(doc.as_of)}.`}
        </KeepWhole>
      </p>{" "}
      <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        {doc.forms.map((f) => {
          const wait = rfeWait(steps, f.form);
          return (
            <li key={f.form} className="border-2 border-border bg-card p-4">
              <h3 className="font-heading text-lg font-bold">{keepWhole(f.form)}</h3>{" "}
              <p className="mt-1 font-heading text-4xl font-bold tabular-nums">{one(f.share)}</p>{" "}
              <div aria-hidden="true" className="mt-2 h-3 border border-border bg-background">
                <div className="h-full bg-chart-blue" style={{ width: `${(f.share / top) * 100}%` }} />
              </div>{" "}
              <p className="mt-2 text-base leading-relaxed">
                {`of ${formatInt(f.cases)} cases showed a request (${formatInt(f.asked)}), ${marginWords(rfeMargin(f))}.`}
              </p>{" "}
              {wait ? <p className="mt-2 border-t-2 border-border pt-2 text-base leading-relaxed">{waitWords(wait)}</p> : null}
            </li>
          );
        })}
      </ul>{" "}
      <RfeMonths doc={doc} since={steps?.since ?? null} />{" "}
      <CaveatFold title="How these are counted" className="mt-4">
        <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-relaxed">
          <li>
            A case already decided when we first read it is left out, because the status page shows only its decision and
            any earlier request can&apos;t be seen.
          </li>{" "}
          <li>Many of these cases are still open, so some will get a request later and the share can rise.</li>{" "}
          <li>
            {steps
              ? `The days count only requests we saw arrive since ${formatAsOf(steps.since)}, when we began checking each case again. A request with no decision yet counts as at least that long.`
              : "The days count only requests we saw arrive."}
          </li>{" "}
          <li>
            We read blocks of neighbouring receipt numbers, so the margin is worked out over blocks, which makes it wider.
          </li>
        </ul>
      </CaveatFold>{" "}
      <p className="mt-4 text-base">
        <Link href="/uscis-case-status" className="link inline-flex min-h-11 items-center">
          Check your own receipt
        </Link>
      </p>
    </section>
  );
}
